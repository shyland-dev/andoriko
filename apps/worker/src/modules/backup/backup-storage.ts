import type { BackupId } from '@andoriko/contracts';

import type { Env } from '../../env';
import type { BackupRow } from './backup-data.repository';
import type { BackupFile, BackupPart } from './backup.repository';

export const FILE_PREFIX = 'files/';
const prefixOf = (id: BackupId) => `backups/${id}/`;
export const partKeyOf = (id: BackupId, name: string) => `${prefixOf(id)}${name}`;
/** Só existe em uma cópia terminada e conferida. É por ele que a restauração começa. */
export const manifestKeyOf = (id: BackupId) => partKeyOf(id, 'manifest.json');

async function hash(content: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Uma linha JSON por registro, em gzip. */
export async function writePart(
  env: Env,
  id: BackupId,
  name: string,
  rows: readonly (BackupRow | BackupFile)[],
): Promise<BackupPart> {
  const lines = rows.map((row) => `${JSON.stringify(row)}\n`).join('');
  const compressed = new Blob([lines]).stream().pipeThrough(new CompressionStream('gzip'));
  const content = await new Response(compressed).arrayBuffer();
  await env.BACKUP.put(partKeyOf(id, name), content);
  return { name, rows: rows.length, size: content.byteLength, sha256: await hash(content) };
}

export async function readPart(env: Env, id: BackupId, name: string): Promise<unknown[]> {
  const object = await env.BACKUP.get(partKeyOf(id, name));
  if (object === null) throw new Error('Falta uma parte do backup');
  const text = await new Response(object.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line): unknown => JSON.parse(line));
}

export async function isPartIntact(
  env: Env,
  id: BackupId,
  { name, sha256 }: Pick<BackupPart, 'name' | 'sha256'>,
): Promise<boolean> {
  const object = await env.BACKUP.get(partKeyOf(id, name));
  return object !== null && (await hash(await object.arrayBuffer())) === sha256;
}

/** Devolve vazio se o arquivo foi apagado da instalação depois de listado. */
export async function copyFile(env: Env, key: string): Promise<BackupFile | undefined> {
  const object = await env.RAW.get(key);
  if (object === null) return undefined;
  const { md5 } = object.checksums;
  const stored = await env.BACKUP.put(`${FILE_PREFIX}${key}`, object.body, {
    // O R2 recusa a gravação se o conteúdo chegar diferente.
    ...(md5 !== undefined && { md5 }),
    ...(object.httpMetadata !== undefined && { httpMetadata: object.httpMetadata }),
    ...(object.customMetadata !== undefined && { customMetadata: object.customMetadata }),
  });
  return { key, etag: stored.etag, size: stored.size };
}

/** Apaga os dados de uma cópia, menos os arquivos, que outras podem usar. */
export async function deleteParts(env: Env, id: BackupId): Promise<void> {
  // O manifesto sai antes: se parar no meio, ela já não parece inteira.
  await env.BACKUP.delete(manifestKeyOf(id));
  for (;;) {
    const { objects, truncated } = await env.BACKUP.list({ prefix: prefixOf(id) });
    if (objects.length > 0) await env.BACKUP.delete(objects.map(({ key }) => key));
    if (!truncated) return;
  }
}
