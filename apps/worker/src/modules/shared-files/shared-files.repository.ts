import {
  MAX_SHARED_FILES,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftId,
  type UserId,
} from '@andoriko/contracts';
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { drafts, sharedFiles } from '../../db/schema';

export interface StoredFile {
  id: DraftAttachmentId;
  draftId: DraftId;
}

/** Só grava no rascunho da pessoa, ainda não enviado. */
export async function insertSharedFile(
  database: D1Database,
  userId: UserId,
  draftId: DraftId,
  { id, fileName, contentType, size }: DraftAttachment,
): Promise<boolean> {
  const { meta } = await drizzle(database).run(sql`
    INSERT INTO ${sharedFiles} (id, draft_id, file_name, content_type, size)
    SELECT ${id}, d.id, ${fileName}, ${contentType}, ${size} FROM ${drafts} d
    WHERE d.id = ${draftId} AND d.user_id = ${userId} AND d.message_id IS NULL
      AND (SELECT count(*) FROM ${sharedFiles} WHERE draft_id = d.id) < ${MAX_SHARED_FILES}
    ON CONFLICT DO NOTHING`);
  return meta.changes > 0;
}

/** Só chamar depois de conferir que o rascunho é da pessoa. */
export async function listSharedFiles(
  database: D1Database,
  draftId: DraftId,
): Promise<DraftAttachment[]> {
  const { id, fileName, contentType, size } = sharedFiles;
  const rows = await drizzle(database)
    .select({ id, fileName, contentType, size })
    .from(sharedFiles)
    .where(eq(sharedFiles.draftId, draftId))
    .orderBy(asc(id));
  return rows.map((file) => ({ ...file, isInline: false, isShared: true }));
}

export async function deleteSharedFile(
  database: D1Database,
  userId: UserId,
  draftId: DraftId,
  id: DraftAttachmentId,
): Promise<boolean> {
  const rows = await drizzle(database)
    .delete(sharedFiles)
    .where(
      and(
        eq(sharedFiles.id, id),
        sql`${sharedFiles.draftId} IN (SELECT id FROM ${drafts}
          WHERE id = ${draftId} AND user_id = ${userId} AND message_id IS NULL)`,
      ),
    )
    .returning({ id: sharedFiles.id });
  return rows.length > 0;
}

export async function setExpiry(
  database: D1Database,
  draftId: DraftId,
  expiresAt: number,
): Promise<void> {
  await drizzle(database)
    .update(sharedFiles)
    .set({ expiresAt })
    .where(eq(sharedFiles.draftId, draftId));
}

/** Só chamar depois de conferir o token. */
export async function findOpenFile(database: D1Database, id: DraftAttachmentId, now: number) {
  const [row] = await drizzle(database)
    .select()
    .from(sharedFiles)
    .where(and(eq(sharedFiles.id, id), gt(sharedFiles.expiresAt, now)));
  return row?.expiresAt == null ? undefined : { ...row, expiresAt: row.expiresAt };
}

/** Vencidos, ou de um rascunho que não existe mais e não foi enviado. */
export async function listUnusedFiles(
  database: D1Database,
  now: number,
  limit: number,
): Promise<StoredFile[]> {
  const { id, draftId, expiresAt } = sharedFiles;
  return drizzle(database)
    .select({ id, draftId })
    .from(sharedFiles)
    .where(
      sql`(${expiresAt} IS NULL OR ${expiresAt} <= ${now})
        AND NOT EXISTS (SELECT 1 FROM ${drafts} d WHERE d.id = ${draftId})`,
    )
    .limit(limit);
}

export async function forgetFiles(database: D1Database, files: StoredFile[]): Promise<void> {
  const ids = JSON.stringify(files.map(({ id }) => id));
  await drizzle(database)
    .delete(sharedFiles)
    .where(inArray(sharedFiles.id, sql`(SELECT value FROM json_each(${ids}))`));
}
