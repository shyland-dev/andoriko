import type {
  Backup,
  BackupFailure,
  BackupId,
  BackupPhase,
  BackupTrigger,
  User,
} from '@andoriko/contracts';
import { and, asc, desc, eq, exists, gt, inArray, lt, ne, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { backupFiles, backupParts, backups, users } from '../../db/schema';
import { activityRecord, activityRecordIfChanged, SYSTEM } from '../audit/audit.repository';

const MAX_LISTED = 50;

export interface BackupPart {
  name: string;
  rows: number;
  size: number;
  sha256: string;
}
export interface BackupFile {
  key: string;
  etag: string;
  size: number;
}
export type StoredBackup = typeof backups.$inferSelect;

/** O que um passo fez e onde o próximo começa. */
export interface StepResult {
  phase: BackupPhase;
  position: string;
  part?: BackupPart;
  messages?: number;
  files?: number;
  bytes?: number;
  damaged?: number;
}

export async function listBackups(database: D1Database): Promise<Backup[]> {
  return drizzle(database)
    .select({
      id: backups.id,
      trigger: backups.trigger,
      status: backups.status,
      phase: backups.phase,
      startedAt: backups.startedAt,
      finishedAt: backups.finishedAt,
      failure: backups.failure,
      damaged: backups.damaged,
      messages: backups.messages,
      files: backups.files,
      bytes: backups.bytes,
    })
    .from(backups)
    .orderBy(desc(backups.id))
    .limit(MAX_LISTED);
}

export async function findBackup(
  database: D1Database,
  id: BackupId,
): Promise<StoredBackup | undefined> {
  const [backup] = await drizzle(database).select().from(backups).where(eq(backups.id, id));
  return backup;
}

/** Devolve `false` se já existe uma em andamento. */
export async function createBackup(
  database: D1Database,
  id: BackupId,
  trigger: BackupTrigger,
  now: number,
  actor?: User,
): Promise<boolean> {
  const db = drizzle(database);
  const insert = db
    .insert(backups)
    .values({ id, trigger, status: 'running', phase: 'messages', startedAt: now, changedAt: now })
    .onConflictDoNothing();
  if (actor === undefined) return (await insert).meta.changes > 0;
  const [created] = await db.batch([
    insert,
    activityRecordIfChanged(database, actor, { kind: 'backup_requested' }),
  ]);
  return created.meta.changes > 0;
}

/** Sem nenhuma conta, não há o que copiar. */
export async function hasAccounts(database: D1Database): Promise<boolean> {
  return (await drizzle(database).select({ id: users.id }).from(users).limit(1)).length > 0;
}

const isAt = ({ id, step }: StoredBackup) =>
  and(eq(backups.id, id), eq(backups.step, step), eq(backups.status, 'running'));

/** Grava o passo. Devolve `false` se outro aviso da fila chegou antes. */
export async function advance(
  database: D1Database,
  backup: StoredBackup,
  { phase, position, part, messages = 0, files = 0, bytes = 0, damaged = 0 }: StepResult,
): Promise<boolean> {
  const db = drizzle(database);
  const update = db
    .update(backups)
    .set({
      phase,
      position,
      step: backup.step + 1,
      changedAt: Date.now(),
      messages: backup.messages + messages,
      files: backup.files + files,
      bytes: backup.bytes + bytes + (part?.size ?? 0),
      damaged: backup.damaged + damaged,
    })
    .where(isAt(backup));
  if (part === undefined) return (await update).meta.changes > 0;
  // Na ordem das colunas em `schema.ts`.
  const [updated] = await db.batch([
    update,
    db.insert(backupParts).select(sql`
      SELECT ${backup.id}, ${part.name}, ${part.rows}, ${part.size}, ${part.sha256}
      WHERE changes() > 0
    `),
  ]);
  return updated.meta.changes > 0;
}

export async function completeBackup(database: D1Database, backup: StoredBackup): Promise<void> {
  const now = Date.now();
  await drizzle(database)
    .update(backups)
    .set({ status: 'complete', step: backup.step + 1, changedAt: now, finishedAt: now })
    .where(isAt(backup));
}

/** Devolve `false` se ela já tinha terminado. */
export async function failBackup(
  database: D1Database,
  id: BackupId,
  failure: BackupFailure,
): Promise<boolean> {
  const db = drizzle(database);
  const now = Date.now();
  const [failed] = await db.batch([
    db
      .update(backups)
      .set({ status: 'failed', failure, changedAt: now, finishedAt: now })
      .where(and(eq(backups.id, id), eq(backups.status, 'running'))),
    activityRecordIfChanged(database, SYSTEM, { kind: 'backup_failed', failure }),
  ]);
  return failed.meta.changes > 0;
}

export async function recordDownload(
  database: D1Database,
  actor: User,
  { startedAt }: StoredBackup,
): Promise<void> {
  await activityRecord(database, actor, { kind: 'backup_downloaded', startedAt });
}

export async function listParts(database: D1Database, id: BackupId): Promise<BackupPart[]> {
  return drizzle(database)
    .select({
      name: backupParts.name,
      rows: backupParts.rows,
      size: backupParts.size,
      sha256: backupParts.sha256,
    })
    .from(backupParts)
    .where(eq(backupParts.backupId, id))
    .orderBy(asc(backupParts.name));
}

export async function findPartAfter(
  database: D1Database,
  id: BackupId,
  name: string,
): Promise<{ name: string; sha256: string } | undefined> {
  const [part] = await drizzle(database)
    .select({ name: backupParts.name, sha256: backupParts.sha256 })
    .from(backupParts)
    .where(and(eq(backupParts.backupId, id), gt(backupParts.name, name)))
    .orderBy(asc(backupParts.name))
    .limit(1);
  return part;
}

const fromJson = (keys: readonly string[]) =>
  sql`(SELECT value FROM json_each(${JSON.stringify(keys)}))`;

const FILE = { key: backupFiles.key, etag: backupFiles.etag, size: backupFiles.size };

export async function findFiles(
  database: D1Database,
  keys: readonly string[],
): Promise<BackupFile[]> {
  return drizzle(database)
    .select(FILE)
    .from(backupFiles)
    .where(inArray(backupFiles.key, fromJson(keys)));
}

/** Registra os arquivos como vistos por esta cópia. */
export async function saveFiles(
  database: D1Database,
  id: BackupId,
  files: readonly BackupFile[],
): Promise<void> {
  await drizzle(database).run(sql`
    INSERT INTO ${backupFiles} (key, etag, size, backup_id)
    SELECT value ->> 'key', value ->> 'etag', value ->> 'size', ${id}
    FROM json_each(${JSON.stringify(files)}) WHERE true
    ON CONFLICT (key) DO UPDATE
    SET etag = excluded.etag, size = excluded.size, backup_id = excluded.backup_id`);
}

export async function listFilesAfter(
  database: D1Database,
  id: BackupId,
  key: string,
  limit: number,
): Promise<BackupFile[]> {
  return drizzle(database)
    .select(FILE)
    .from(backupFiles)
    .where(and(eq(backupFiles.backupId, id), gt(backupFiles.key, key)))
    .orderBy(asc(backupFiles.key))
    .limit(limit);
}

/** Sem o registro, a próxima cópia leva o arquivo de novo. */
export async function forgetFiles(database: D1Database, keys: readonly string[]): Promise<void> {
  await drizzle(database)
    .delete(backupFiles)
    .where(inArray(backupFiles.key, fromJson(keys)));
}

/** A última que começou e a última boa. */
export async function readLatest(
  database: D1Database,
): Promise<{ latest: StoredBackup | undefined; complete: StoredBackup | undefined }> {
  const db = drizzle(database);
  const [[latest], [complete]] = await db.batch([
    db.select().from(backups).orderBy(desc(backups.id)).limit(1),
    db
      .select()
      .from(backups)
      .where(eq(backups.status, 'complete'))
      .orderBy(desc(backups.id))
      .limit(1),
  ]);
  return { latest, complete };
}

/** As que falharam e ainda ocupam espaço. */
export async function listFailedWithParts(database: D1Database): Promise<BackupId[]> {
  const db = drizzle(database);
  const rows = await db
    .select({ id: backups.id })
    .from(backups)
    .where(
      and(
        eq(backups.status, 'failed'),
        exists(
          db
            .select({ name: backupParts.name })
            .from(backupParts)
            .where(eq(backupParts.backupId, backups.id)),
        ),
      ),
    );
  return rows.map(({ id }) => id);
}

export async function forgetParts(database: D1Database, id: BackupId): Promise<void> {
  await drizzle(database).delete(backupParts).where(eq(backupParts.backupId, id));
}

/** As que passaram do prazo, menos a última boa. */
export async function listExpired(
  database: D1Database,
  before: number,
  keep: BackupId | undefined,
): Promise<BackupId[]> {
  const rows = await drizzle(database)
    .select({ id: backups.id })
    .from(backups)
    .where(
      and(
        lt(backups.startedAt, before),
        ne(backups.status, 'running'),
        keep === undefined ? undefined : ne(backups.id, keep),
      ),
    );
  return rows.map(({ id }) => id);
}

export async function deleteBackup(database: D1Database, id: BackupId): Promise<void> {
  await drizzle(database).delete(backups).where(eq(backups.id, id));
}

/** Arquivos que nenhuma cópia guardada usa mais. */
export async function listUnusedBackupFiles(
  database: D1Database,
  limit: number,
): Promise<string[]> {
  const rows = await drizzle(database)
    .select({ key: backupFiles.key })
    .from(backupFiles)
    .where(
      sql`${backupFiles.backupId} < (SELECT min(id) FROM ${backups} WHERE status = 'complete')`,
    )
    .limit(limit);
  return rows.map(({ key }) => key);
}
