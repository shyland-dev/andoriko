import {
  MAX_ATTACHMENTS_SIZE,
  MAX_DRAFT_ATTACHMENTS,
  MAX_DRAFTS,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftContent,
  type DraftId,
  type MessageId,
  type UserId,
} from '@andoriko/contracts';
import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { draftAttachments, drafts } from '../../db/schema';
import { renderText } from './render-body';

/** Bastam para o resumo da lista. */
const SNIPPET_SOURCE = 1_000;
const summarize = (body: DraftContent['body']) => renderText(body).slice(0, SNIPPET_SOURCE);

/** Única regra de acesso a rascunhos: só quem escreve, e só enquanto não foi enviado. */
const isOwn = (userId: UserId, id: DraftId) =>
  and(eq(drafts.id, id), eq(drafts.userId, userId), isNull(drafts.messageId));

const toColumns = ({ from, recipients, subject, body, source }: DraftContent) => ({
  fromAddress: from,
  recipients,
  subject,
  body,
  text: summarize(body),
  source,
});

/** Devolve `false` se o id já existe ou se a pessoa atingiu o limite. */
export async function insertDraft(
  database: D1Database,
  userId: UserId,
  id: DraftId,
  { from, recipients, subject, body, source }: DraftContent,
  now: number,
): Promise<boolean> {
  const { meta } = await drizzle(database).run(sql`
    INSERT INTO ${drafts}
      (id, user_id, from_address, recipients, subject, text, body, source, revision,
        updated_at)
    SELECT ${id}, ${userId}, ${from}, ${JSON.stringify(recipients)}, ${subject}, ${summarize(body)},
      ${JSON.stringify(body)}, ${source && JSON.stringify(source)}, 1, ${now}
    WHERE (SELECT count(*) FROM ${drafts} WHERE user_id = ${userId} AND message_id IS NULL)
      < ${MAX_DRAFTS}
    ON CONFLICT DO NOTHING`);
  return meta.changes > 0;
}

/** Só grava sobre a revisão que a tela leu. Devolve a nova. */
export async function updateDraft(
  database: D1Database,
  userId: UserId,
  id: DraftId,
  revision: number,
  content: DraftContent,
  now: number,
): Promise<number | undefined> {
  const [row] = await drizzle(database)
    .update(drafts)
    .set({ ...toColumns(content), revision: revision + 1, updatedAt: now })
    .where(and(isOwn(userId, id), eq(drafts.revision, revision)))
    .returning({ revision: drafts.revision });
  return row?.revision;
}

export async function findDraft(database: D1Database, userId: UserId, id: DraftId) {
  const [row] = await drizzle(database).select().from(drafts).where(isOwn(userId, id));
  if (row === undefined) return undefined;
  const { fromAddress: from, recipients, subject, body, source, revision, updatedAt } = row;
  return { id, revision, updatedAt, content: { from, recipients, subject, body, source } };
}

/** A mensagem que saiu do rascunho e ainda pode ser desfeita. */
export async function findDraftMessage(
  database: D1Database,
  userId: UserId,
  id: DraftId,
): Promise<MessageId | undefined> {
  const [row] = await drizzle(database)
    .select({ messageId: drafts.messageId })
    .from(drafts)
    .where(and(eq(drafts.id, id), eq(drafts.userId, userId), isNotNull(drafts.messageId)));
  return row?.messageId ?? undefined;
}

/** Só chamar depois de conferir que o rascunho é da pessoa. */
export async function listAttachments(
  database: D1Database,
  draftId: DraftId,
): Promise<DraftAttachment[]> {
  const { id, fileName, contentType, size } = draftAttachments;
  return drizzle(database)
    .select({ id, fileName, contentType, size })
    .from(draftAttachments)
    .where(eq(draftAttachments.draftId, draftId))
    .orderBy(asc(id));
}

export async function listDrafts(database: D1Database, userId: UserId) {
  return drizzle(database)
    .select({
      id: drafts.id,
      recipients: drafts.recipients,
      subject: drafts.subject,
      text: drafts.text,
      updatedAt: drafts.updatedAt,
      hasAttachments: sql`EXISTS (
        SELECT 1 FROM ${draftAttachments} a WHERE a.draft_id = drafts.id)`.mapWith(Boolean),
    })
    .from(drafts)
    .where(and(eq(drafts.userId, userId), isNull(drafts.messageId)))
    .orderBy(desc(drafts.updatedAt), desc(drafts.id))
    .limit(MAX_DRAFTS);
}

export async function deleteDraft(
  database: D1Database,
  userId: UserId,
  id: DraftId,
): Promise<boolean> {
  const rows = await drizzle(database)
    .delete(drafts)
    .where(isOwn(userId, id))
    .returning({ id: drafts.id });
  return rows.length > 0;
}

/** Confere tudo no mesmo comando: arquivos enviados ao mesmo tempo não passam do limite juntos. */
export async function insertAttachment(
  database: D1Database,
  userId: UserId,
  draftId: DraftId,
  { id, fileName, contentType, size }: DraftAttachment,
): Promise<boolean> {
  const { meta } = await drizzle(database).run(sql`
    INSERT INTO ${draftAttachments} (id, draft_id, file_name, content_type, size)
    SELECT ${id}, d.id, ${fileName}, ${contentType}, ${size} FROM ${drafts} d
    WHERE d.id = ${draftId} AND d.user_id = ${userId} AND d.message_id IS NULL
      AND (SELECT coalesce(sum(size), 0) + ${size} FROM ${draftAttachments}
        WHERE draft_id = d.id) <= ${MAX_ATTACHMENTS_SIZE}
      AND (SELECT count(*) FROM ${draftAttachments}
        WHERE draft_id = d.id) < ${MAX_DRAFT_ATTACHMENTS}`);
  return meta.changes > 0;
}

export async function deleteAttachment(
  database: D1Database,
  userId: UserId,
  draftId: DraftId,
  id: DraftAttachmentId,
): Promise<boolean> {
  const rows = await drizzle(database)
    .delete(draftAttachments)
    .where(
      and(
        eq(draftAttachments.id, id),
        sql`${draftAttachments.draftId} IN
          (SELECT id FROM ${drafts} WHERE id = ${draftId} AND user_id = ${userId} AND message_id IS NULL)`,
      ),
    )
    .returning({ id: draftAttachments.id });
  return rows.length > 0;
}
