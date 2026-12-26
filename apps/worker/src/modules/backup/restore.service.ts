import type { RestoreRequest, RestoreResult } from '@andoriko/contracts';
import * as z from 'zod';

import type { Env } from '../../env';
import { registerNetworkAttempt, type TooManyAttempts } from '../auth/auth.service';
import { createSessionToken, hashSecret } from '../auth/secrets';
import { findDelivery } from '../inbound/inbound.repository';
import { RAW_PREFIX } from '../inbound/inbound.service';
import { closeStale } from '../outbound/outbound.repository';
import { readSchemaVersion, type BackupRow } from './backup-data.repository';
import { FORMAT } from './backup.service';
import {
  beginRestore,
  endRestore,
  findRestore,
  restoreRows,
  type Restore,
} from './restore.repository';

const MAX_RESTORE = 24 * 60 * 60_000;

export type BeginResult =
  | { outcome: 'started'; token: string }
  | { outcome: 'invalid_code' | 'incompatible' | 'not_empty' }
  | TooManyAttempts;

export async function startRestore(
  env: Env,
  { code, manifest }: RestoreRequest,
  expectedCode: string | undefined,
  address: string,
): Promise<BeginResult> {
  const blocked = await registerNetworkAttempt(env.DB, 'setup', address);
  if (blocked) return blocked;
  if (expectedCode === undefined || hashSecret(code) !== hashSecret(expectedCode)) {
    return { outcome: 'invalid_code' };
  }
  if (manifest.format !== FORMAT || manifest.schema !== (await readSchemaVersion(env.DB))) {
    return { outcome: 'incompatible' };
  }
  const token = createSessionToken();
  const { id: backupId, startedAt, messages, files } = manifest;
  const restore = {
    backupId,
    startedAt,
    messages,
    files,
    tokenHash: hashSecret(token),
    begunAt: Date.now(),
  };
  const isStarted = await beginRestore(env.DB, restore);
  return isStarted ? { outcome: 'started', token } : { outcome: 'not_empty' };
}

export async function findOpenRestore(
  env: Env,
  token: string | undefined,
): Promise<Restore | undefined> {
  const restore = await findRestore(env.DB);
  return token !== undefined && restore?.tokenHash === hashSecret(token) ? restore : undefined;
}

/** O cron espera: ele apagaria arquivos cujo registro ainda não chegou. Uma abandonada não o segura. */
export async function isRestoring(env: Env, now: number): Promise<boolean> {
  const restore = await findRestore(env.DB);
  return restore !== undefined && restore.begunAt > now - MAX_RESTORE;
}

const rowSchema = z.strictObject({
  table: z.string(),
  row: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
});

/** Devolve `false` se a parte não é de um backup deste formato. */
export async function restorePart(env: Env, body: ReadableStream): Promise<boolean> {
  const rows: BackupRow[] = [];
  try {
    const text = await new Response(body.pipeThrough(new DecompressionStream('gzip'))).text();
    for (const line of text.split('\n')) {
      if (line !== '') rows.push(rowSchema.parse(JSON.parse(line)));
    }
  } catch {
    return false;
  }
  return restoreRows(env.DB, rows);
}

/** O R2 recusa o arquivo se o conteúdo não bater com o MD5. */
export async function restoreFile(
  env: Env,
  key: string,
  md5: string,
  body: ReadableStream,
): Promise<void> {
  const delivery = key.startsWith(RAW_PREFIX)
    ? await findDelivery(env.DB, key.slice(RAW_PREFIX.length, -'.eml'.length))
    : undefined;
  await env.RAW.put(key, body, {
    md5,
    // Os originais guardam para quem vieram, para poderem ser lidos de novo sem o banco.
    ...(delivery !== undefined && {
      httpMetadata: { contentType: 'message/rfc822' },
      customMetadata: {
        recipient: delivery.recipient,
        receivedAt: delivery.receivedAt.toString(),
      },
    }),
  });
}

async function countFiles(env: Env): Promise<number> {
  let total = 0;
  let startAfter: string | undefined;
  for (;;) {
    const page = await env.RAW.list(startAfter === undefined ? {} : { startAfter });
    total += page.objects.length;
    startAfter = page.objects.at(-1)?.key;
    if (!page.truncated || startAfter === undefined) return total;
  }
}

/** Devolve vazio se faltam arquivos: a restauração continua aberta. */
export async function finishRestore(
  env: Env,
  restore: Restore,
): Promise<RestoreResult | undefined> {
  const files = await countFiles(env);
  if (files < restore.files) return undefined;
  // A instalação de onde a cópia veio ainda pode enviar as agendadas: aqui, só se a pessoa pedir.
  const always = Number.MAX_SAFE_INTEGER;
  await closeStale(env.DB, { interruptedBefore: always, expiredBefore: always }, Date.now());
  return { messages: await endRestore(env.DB, restore.startedAt), files };
}
