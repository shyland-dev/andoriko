import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { FILE_PREFIX, manifestKeyOf, partKeyOf, readPart } from './backup-storage';
import { listParts, type BackupPart, type StoredBackup } from './backup.repository';
import { TAR_END, tarHeader, tarPadding } from './tar';

const fileSchema = z.object({ key: z.string(), etag: z.string(), size: z.int() });
const isFileList = ({ name }: BackupPart) => name.includes('-files-');

async function writeObject(
  writable: WritableStream<Uint8Array>,
  name: string,
  object: R2ObjectBody | null,
  time: number,
  expected?: { etag?: string; size: number },
): Promise<void> {
  if (object === null) throw new Error('Falta um item no backup');
  if (
    expected !== undefined &&
    (object.size !== expected.size || (expected.etag ?? object.etag) !== object.etag)
  ) {
    await object.body.cancel();
    throw new Error('Um item do backup mudou');
  }
  const write = async (bytes: Uint8Array) => {
    const writer = writable.getWriter();
    await writer.write(bytes);
    writer.releaseLock();
  };
  await write(tarHeader(name, object.size, time));
  await object.body.pipeTo(writable, { preventClose: true });
  await write(tarPadding(object.size));
}

async function writeAll(
  env: Env,
  { id, startedAt }: StoredBackup,
  writable: WritableStream<Uint8Array>,
): Promise<void> {
  const parts = await listParts(env.DB, id);
  for (const part of parts) {
    const object = await env.BACKUP.get(partKeyOf(id, part.name));
    await writeObject(writable, `parts/${part.name}`, object, startedAt, part);
  }
  for (const part of parts.filter(isFileList)) {
    for (const row of await readPart(env, id, part.name)) {
      const file = fileSchema.parse(row);
      const object = await env.BACKUP.get(`${FILE_PREFIX}${file.key}`);
      await writeObject(writable, `${FILE_PREFIX}${file.key}`, object, startedAt, file);
    }
  }
  // Por último: um download cortado fica sem ele, e a restauração o recusa.
  await writeObject(writable, 'manifest.json', await env.BACKUP.get(manifestKeyOf(id)), startedAt);
  const writer = writable.getWriter();
  await writer.write(TAR_END);
  await writer.close();
}

/** A cópia inteira em um arquivo só, sem passar pela memória. */
export function streamBackup(
  env: Env,
  backup: StoredBackup,
): { body: ReadableStream<Uint8Array>; finished: Promise<void> } {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const finished = writeAll(env, backup, writable).catch(async (error: unknown) => {
    console.error(`Falha ao baixar o backup ${backup.id}`, toLoggableError(error));
    // Corta a resposta, para o navegador não dar o arquivo como completo.
    await writable.abort(error).catch(() => undefined);
  });
  return { body: readable, finished };
}

export const fileNameOf = ({ startedAt }: { startedAt: number }): string =>
  `andoriko-${new Date(startedAt).toISOString().slice(0, 16).replaceAll(':', '-')}.tar`;
