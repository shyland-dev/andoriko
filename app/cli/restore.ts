import { setTimeout as sleep } from 'node:timers/promises';

import { Archive, ArchiveError, type Manifest } from './archive.ts';
import { InstallError, type Environment } from './install.ts';
import type { Messages } from './messages.ts';
import type { RestoreOptions } from './options.ts';
import { readInstalledDomain } from './worker-config.ts';

const FILES_AT_ONCE = 4;
const MAX_TRIES = 5;
const PROGRESS_EVERY = 100;
/** O mesmo de `@andoriko/contracts`, que a CLI não carrega para rodar sem build. */
const TOKEN_HEADER = 'Andoriko-Restore-Token';

export type RestoreEnvironment = Pick<
  Environment,
  'ask' | 'messages' | 'print' | 'readInstalledConfig'
> & {
  fetch: typeof fetch;
  /** Espera antes de tentar de novo. */
  wait?: (milliseconds: number) => Promise<unknown>;
};

type Send = (
  method: string,
  path: string,
  body?: string | Uint8Array<ArrayBuffer>,
  token?: string,
) => Promise<Response>;

/** Repete o que falhou por rede ou no servidor: gravar de novo a mesma coisa não duplica. */
function createSender({ fetch, wait = sleep }: RestoreEnvironment, url: string): Send {
  return async (method, path, body, token) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await fetch(`${url}/api/restore${path}`, {
        method,
        headers: { Origin: url, ...(token !== undefined && { [TOKEN_HEADER]: token }) },
        ...(body !== undefined && { body }),
      }).catch(() => undefined);
      if (response !== undefined && response.status < 500) return response;
      if (attempt === MAX_TRIES) return response ?? Response.error();
      await wait(1_000 * 2 ** attempt);
    }
  };
}

async function readErrorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => undefined)) as
    { error?: { code?: string } } | undefined;
  return body?.error?.code ?? response.status.toString();
}

async function explain(response: Response, { restore }: Messages): Promise<InstallError> {
  if (response.type === 'error') return new InstallError(restore.stopped(restore.noAnswer));
  const code = await readErrorCode(response);
  const known: Record<string, string> = {
    invalid_setup_code: restore.invalidCode,
    invalid_request: restore.invalidCode,
    too_many_attempts: restore.tooManyAttempts,
    backup_incompatible: restore.incompatible,
    installation_not_empty: restore.notEmpty,
  };
  return new InstallError(known[code] ?? restore.stopped(code));
}

/** Roda `action` em todos os itens, alguns por vez. */
async function forEach<T>(items: readonly T[], action: (item: T) => Promise<void>): Promise<void> {
  const queue = items.values();
  const work = async () => {
    for (const item of queue) await action(item);
  };
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, work));
}

async function sendAll(
  environment: RestoreEnvironment,
  send: Send,
  archive: Archive,
  manifest: Manifest,
): Promise<void> {
  const { ask, messages, print } = environment;
  const { restore } = messages;
  print(restore.checking);
  const { parts, files } = await archive.verify(manifest);

  const { format, id, schema, startedAt } = manifest;
  const request = {
    code: (await ask(restore.askCode)).trim(),
    manifest: { format, id, schema, startedAt, messages: manifest.messages, files: files.length },
  };
  const begun = await send('POST', '', JSON.stringify(request));
  if (!begun.ok) throw await explain(begun, messages);
  const { token } = (await begun.json()) as { token: string };

  const put = async (path: string, name: string) => {
    const content = new Uint8Array(await archive.read(name));
    const response = await send('PUT', path, content, token);
    if (!response.ok) throw await explain(response, messages);
  };
  print(restore.sendingData);
  for (const name of parts) await put('/parts', `parts/${name}`);

  print(restore.sendingFiles(files.length));
  let sent = 0;
  await forEach(files, async ({ key, etag }) => {
    const query = new URLSearchParams({ key, md5: etag });
    await put(`/files?${query.toString()}`, `files/${key}`);
    sent += 1;
    if (sent % PROGRESS_EVERY === 0) print(`  ${sent.toString()} / ${files.length.toString()}`);
  });

  const finished = await send('POST', '/finish', undefined, token);
  if (!finished.ok) throw await explain(finished, messages);
  const { messages: total } = (await finished.json()) as { messages: number };
  print(restore.done(total));
  if (total < manifest.messages) print(restore.discarded(manifest.messages - total));
}

/** Leva um backup baixado para uma instalação sem contas. Pode ser repetido depois de uma falha. */
export async function restoreBackup(
  environment: RestoreEnvironment,
  { file, domain, name }: RestoreOptions,
): Promise<void> {
  const { ask, messages, print } = environment;
  const { restore } = messages;
  const host = domain ?? readInstalledDomain(environment.readInstalledConfig() ?? '{}', name);
  if (host === undefined) throw new InstallError(messages.needsDomain);
  const url = `https://${host}`;

  let archive: Archive | undefined;
  try {
    archive = await Archive.open(file);
    const manifest = await archive.readManifest();
    print(restore.plan(new Date(manifest.startedAt), manifest.messages, manifest.files));
    print(`  ${messages.address}: ${url}`);
    print(restore.missing);
    if (!messages.yes.test((await ask(messages.confirm)).trim())) {
      print(messages.cancelled);
      return;
    }
    await sendAll(environment, createSender(environment, url), archive, manifest);
    print(messages.ready(url));
  } catch (error) {
    if (error instanceof ArchiveError) throw new InstallError(restore.damaged(error.message));
    throw error;
  } finally {
    await archive?.close();
  }
}
