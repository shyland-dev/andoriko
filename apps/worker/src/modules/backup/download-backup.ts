import * as z from 'zod';

import type { Env } from '../../env';
import { streamBody, type Write } from '../../http/stream-body';
import { FILE_PREFIX, manifestKeyOf, partKeyOf, readPart } from './backup-storage';
import { listParts, type BackupPart, type StoredBackup } from './backup.repository';
import { TAR_END, tarHeader, tarPadding } from './tar';

const fileSchema = z.object({ key: z.string(), etag: z.string(), size: z.int() });
const isFileList = ({ name }: BackupPart) => name.includes('-files-');

interface Target {
  writable: WritableStream<Uint8Array>;
  write: Write;
}

async function writeObject(
  { writable, write }: Target,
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
  await write(tarHeader(name, object.size, time));
  await object.body.pipeTo(writable, { preventClose: true });
  await write(tarPadding(object.size));
}

async function writeAll(env: Env, { id, startedAt }: StoredBackup, target: Target): Promise<void> {
  const parts = await listParts(env.DB, id);
  for (const part of parts) {
    const object = await env.BACKUP.get(partKeyOf(id, part.name));
    await writeObject(target, `parts/${part.name}`, object, startedAt, part);
  }
  for (const part of parts.filter(isFileList)) {
    for (const row of await readPart(env, id, part.name)) {
      const file = fileSchema.parse(row);
      const object = await env.BACKUP.get(`${FILE_PREFIX}${file.key}`);
      await writeObject(target, `${FILE_PREFIX}${file.key}`, object, startedAt, file);
    }
  }
  // Por último: um download cortado fica sem ele, e a restauração o recusa.
  await writeObject(target, 'manifest.json', await env.BACKUP.get(manifestKeyOf(id)), startedAt);
  await target.write(TAR_END);
}

/** A cópia inteira em um arquivo só. */
export const streamBackup = (env: Env, backup: StoredBackup) =>
  streamBody(`o backup ${backup.id}`, (writable, write) =>
    writeAll(env, backup, { writable, write }),
  );

export const fileNameOf = ({ startedAt }: { startedAt: number }): string =>
  `andoriko-${new Date(startedAt).toISOString().slice(0, 16).replaceAll(':', '-')}.tar`;
