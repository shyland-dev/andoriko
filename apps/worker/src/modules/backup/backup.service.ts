import {
  backupIdSchema,
  type BackupFailure,
  type BackupId,
  type BackupPhase,
  type BackupTrigger,
  type User,
} from '@andoriko/contracts';
import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { newId } from '../../ids';
import { notifyBackupFailure } from '../push/push.service';
import { readMessages, readSchemaVersion, readTable, TABLES } from './backup-data.repository';
import { copyFile, FILE_PREFIX, isPartIntact, manifestKeyOf, writePart } from './backup-storage';
import {
  advance,
  completeBackup,
  createBackup,
  failBackup,
  findBackup,
  findFiles,
  findPartAfter,
  forgetFiles,
  listFilesAfter,
  listParts,
  saveFiles,
  type BackupFile,
  type StepResult,
  type StoredBackup,
} from './backup.repository';

/** Muda quando a restauração precisar ler os arquivos de outro jeito. */
export const FORMAT = 1;
/** Depois disso, o resto continua em outra execução da fila. */
const TURN = 10_000;
const MAX_ATTEMPTS = 5;
const FILES_PER_STEP = 200;
const COPIES_AT_ONCE = 6;
const CHECKED_PER_STEP = 1_000;

const jobSchema = z.strictObject({ backupId: backupIdSchema, step: z.int() });
export type BackupJob = z.infer<typeof jobSchema>;

/** Começa uma cópia. Devolve `false` se já existe uma em andamento. */
export async function startBackup(
  env: Env,
  trigger: BackupTrigger,
  now: number,
  actor?: User,
): Promise<boolean> {
  const id = backupIdSchema.parse(newId());
  if (!(await createBackup(env.DB, id, trigger, now, actor))) return false;
  await env.BACKUPS.send({ backupId: id, step: 0 });
  return true;
}

/** O final aleatório evita que dois avisos repetidos escrevam no mesmo arquivo. */
const nameOf = (kind: string, { step }: StoredBackup) =>
  `${step.toString().padStart(8, '0')}-${kind}-${newId().slice(-12)}.jsonl.gz`;

async function copyMessages(env: Env, backup: StoredBackup): Promise<StepResult> {
  const { rows, messages, last } = await readMessages(env.DB, Number(backup.position));
  if (messages === 0) return { phase: 'tables', position: '' };
  const part = await writePart(env, backup.id, nameOf('data', backup), rows);
  return { phase: 'messages', position: last.toString(), part, messages };
}

/** A posição é o número da tabela e o da última linha lida dela. */
async function copyTables(env: Env, backup: StoredBackup): Promise<StepResult> {
  const [index = 0, after = 0] = backup.position.split(':').map(Number);
  const table = TABLES[index];
  if (table === undefined) return { phase: 'files', position: '' };
  const { rows, last } = await readTable(env.DB, table, after);
  const position =
    last === undefined ? `${(index + 1).toString()}:0` : `${index.toString()}:${last.toString()}`;
  if (rows.length === 0) return { phase: 'tables', position };
  const part = await writePart(env, backup.id, nameOf('data', backup), rows);
  return { phase: 'tables', position, part };
}

/** Os arquivos vêm depois do banco: tudo o que as mensagens copiadas citam já foi gravado. */
async function copyFiles(env: Env, backup: StoredBackup): Promise<StepResult> {
  const { position } = backup;
  const { objects, truncated } = await env.RAW.list({
    limit: FILES_PER_STEP,
    ...(position !== '' && { startAfter: position }),
  });
  const last = objects.at(-1)?.key;
  if (last === undefined) return { phase: 'check_parts', position: '' };

  const known = new Map(
    (
      await findFiles(
        env.DB,
        objects.map(({ key }) => key),
      )
    ).map((file) => [file.key, file]),
  );
  const files: BackupFile[] = [];
  const missing: string[] = [];
  for (const { key, etag, size } of objects) {
    const file = known.get(key);
    if (file?.etag === etag && file.size === size) files.push(file);
    else missing.push(key);
  }
  for (let start = 0; start < missing.length; start += COPIES_AT_ONCE) {
    const copied = await Promise.all(
      missing.slice(start, start + COPIES_AT_ONCE).map((key) => copyFile(env, key)),
    );
    files.push(...copied.filter((file) => file !== undefined));
  }
  await saveFiles(env.DB, backup.id, files);
  return {
    ...(truncated ? { phase: 'files', position: last } : { phase: 'check_parts', position: '' }),
    part: await writePart(env, backup.id, nameOf('files', backup), files),
    files: files.length,
    bytes: files.reduce((total, { size }) => total + size, 0),
  };
}

async function checkParts(env: Env, { id, position }: StoredBackup): Promise<StepResult> {
  const part = await findPartAfter(env.DB, id, position);
  if (part === undefined) return { phase: 'check_files', position: '' };
  const damaged = (await isPartIntact(env, id, part)) ? 0 : 1;
  return { phase: 'check_parts', position: part.name, damaged };
}

/**
 * Compara o que está no bucket com o que devia estar, na mesma ordem. O etag vem do conteúdo, então
 * não é preciso ler os arquivos. Sem `position` na volta, acabou.
 */
async function checkFiles(
  env: Env,
  { id, position }: StoredBackup,
): Promise<{ position: string | undefined; damaged: number }> {
  const [expected, stored] = await Promise.all([
    listFilesAfter(env.DB, id, position, CHECKED_PER_STEP),
    env.BACKUP.list({
      prefix: FILE_PREFIX,
      limit: CHECKED_PER_STEP,
      ...(position !== '' && { startAfter: `${FILE_PREFIX}${position}` }),
    }),
  ]);
  const found = new Map(
    stored.objects.map(({ key, etag, size }) => [key.slice(FILE_PREFIX.length), { etag, size }]),
  );
  // Cada lista só garante o que vem até o último item dela.
  const ends = [
    expected.length === CHECKED_PER_STEP ? expected.at(-1)?.key : undefined,
    stored.truncated ? stored.objects.at(-1)?.key.slice(FILE_PREFIX.length) : undefined,
  ].filter((end) => end !== undefined);
  const end = ends.sort()[0];
  const damaged = expected.filter(({ key, etag, size }) => {
    if (end !== undefined && key > end) return false;
    const file = found.get(key);
    return file?.etag !== etag || file.size !== size;
  });
  if (damaged.length > 0)
    await forgetFiles(
      env.DB,
      damaged.map(({ key }) => key),
    );
  return { position: end, damaged: damaged.length };
}

const COPY_STEPS: Record<
  Exclude<BackupPhase, 'check_files'>,
  (env: Env, backup: StoredBackup) => Promise<StepResult>
> = { messages: copyMessages, tables: copyTables, files: copyFiles, check_parts: checkParts };

async function finish(env: Env, backup: StoredBackup): Promise<void> {
  const [schema, parts] = await Promise.all([
    readSchemaVersion(env.DB),
    listParts(env.DB, backup.id),
  ]);
  const { id, startedAt, messages, files, bytes } = backup;
  const manifest = { format: FORMAT, id, schema, startedAt, messages, files, bytes, parts };
  await env.BACKUP.put(manifestKeyOf(id), JSON.stringify(manifest));
  await completeBackup(env.DB, backup);
}

export async function endWithFailure(
  env: Env,
  id: BackupId,
  failure: BackupFailure,
): Promise<void> {
  if (await failBackup(env.DB, id, failure)) await notifyBackupFailure(env);
}

/** Dá um passo. Devolve `false` quando não há mais o que fazer. */
async function takeStep(env: Env, backup: StoredBackup): Promise<boolean> {
  if (backup.phase !== 'check_files') {
    return advance(env.DB, backup, await COPY_STEPS[backup.phase](env, backup));
  }
  const { position, damaged } = await checkFiles(env, backup);
  if (position !== undefined) {
    return advance(env.DB, backup, { phase: 'check_files', position, damaged });
  }
  if (backup.damaged + damaged === 0) {
    await finish(env, backup);
    return false;
  }
  const result = { phase: 'check_files', position: backup.position, damaged } as const;
  if (await advance(env.DB, backup, result)) await endWithFailure(env, backup.id, 'damaged');
  return false;
}

async function work(env: Env, { backupId, step }: BackupJob, isRetry: boolean): Promise<void> {
  const deadline = Date.now() + TURN;
  let backup = await findBackup(env.DB, backupId);
  // Na segunda tentativa, o passo pode ter sido gravado sem o aviso do seguinte sair.
  if (backup === undefined || (backup.step !== step && !isRetry)) return;
  while (backup?.status === 'running') {
    if (Date.now() >= deadline) {
      await env.BACKUPS.send({ backupId, step: backup.step });
      return;
    }
    if (!(await takeStep(env, backup))) return;
    backup = await findBackup(env.DB, backupId);
  }
}

export async function handleBackupBatch(batch: MessageBatch, env: Env): Promise<void> {
  for (const job of batch.messages) {
    const parsed = jobSchema.safeParse(job.body);
    if (!parsed.success) {
      console.error(`Aviso inválido em ${batch.queue}`);
      job.ack();
      continue;
    }
    try {
      await work(env, parsed.data, job.attempts > 1);
      job.ack();
    } catch (error) {
      console.error(`Falha no backup ${parsed.data.backupId}`, toLoggableError(error));
      if (job.attempts < MAX_ATTEMPTS) {
        job.retry();
        continue;
      }
      await endWithFailure(env, parsed.data.backupId, 'error');
      job.ack();
    }
  }
}
