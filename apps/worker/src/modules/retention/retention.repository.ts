import type {
  MailboxId,
  MessageId,
  RetentionFolder,
  RetentionRequest,
  User,
} from '@andoriko/contracts';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { attachments, mailboxes, messages, removedFiles } from '../../db/schema';
import { activityRecordIfChanged } from '../audit/audit.repository';
import { rawKeyOf } from '../inbound/inbound.service';
import { valuesOf } from '../messages/json-values';
import { attachmentPrefixOf, htmlKeyOf } from '../messages/message-files';

const DAY = 24 * 60 * 60 * 1_000;

/** Quantas seriam apagadas agora com este prazo. */
export async function countExpired(
  database: D1Database,
  mailboxId: MailboxId,
  { folder, days }: RetentionRequest,
  now: number,
): Promise<number> {
  if (days === null) return 0;
  return drizzle(database).$count(
    messages,
    and(
      eq(messages.mailboxId, mailboxId),
      eq(messages.folder, folder),
      lte(messages.movedAt, now - days * DAY),
    ),
  );
}

export async function saveRetention(
  database: D1Database,
  actor: User,
  mailbox: { id: MailboxId; name: string },
  { folder, days }: RetentionRequest,
): Promise<void> {
  const db = drizzle(database);
  const column = folder === 'trash' ? mailboxes.trashDays : mailboxes.spamDays;
  await db.batch([
    db
      .update(mailboxes)
      .set(folder === 'trash' ? { trashDays: days } : { spamDays: days })
      .where(sql`id = ${mailbox.id} AND ${column} IS NOT ${days}`),
    activityRecordIfChanged(database, actor, {
      kind: 'mailbox_retention_changed',
      mailbox: mailbox.name,
      folder,
      days,
    }),
  ]);
}

/**
 * Apaga do banco até `limit` mensagens vencidas e anota os arquivos delas, no mesmo lote. Decide na
 * hora de apagar: a que alguém acabou de tirar da pasta fica. Uma caixa em exclusão ainda pode
 * voltar, e nada sai dela. Devolve de que caixas algo saiu.
 */
export async function removeExpired(
  database: D1Database,
  now: number,
  limit: number,
): Promise<MailboxId[]> {
  const db = drizzle(database);
  const isPast = (folder: RetentionFolder, days: 'trash_days' | 'spam_days') =>
    sql`(m.folder = ${folder} AND m.moved_at <= ${now} - b.${sql.raw(days)} * ${DAY})`;
  // A ordem faz os dois comandos escolherem as mesmas.
  const expired = sql`
    SELECT m.id FROM ${messages} m JOIN ${mailboxes} b ON b.id = m.mailbox_id
    WHERE b.deletes_at IS NULL AND (${isPast('trash', 'trash_days')} OR ${isPast('spam', 'spam_days')})
    ORDER BY m.seq LIMIT ${limit}`;
  const id = '?' as MessageId;
  const [, rows] = await db.batch([
    db.insert(removedFiles).select(sql`
      WITH expired AS (${expired})
      SELECT replace(${rawKeyOf(id)}, '?', id) FROM expired
      UNION ALL
      SELECT replace(${htmlKeyOf(id)}, '?', m.id) FROM ${messages} m
        WHERE m.has_html = 1 AND m.id IN (SELECT id FROM expired)
      UNION ALL
      SELECT replace(${attachmentPrefixOf(id)}, '?', a.message_id) || a.position FROM ${attachments} a
        WHERE a.message_id IN (SELECT id FROM expired)
    `),
    db
      .delete(messages)
      .where(inArray(messages.id, sql`(${expired})`))
      .returning({ mailboxId: messages.mailboxId }),
  ]);
  return [...new Set(rows.map(({ mailboxId }) => mailboxId))];
}

export async function listRemovedFiles(database: D1Database, limit: number): Promise<string[]> {
  const rows = await drizzle(database).select().from(removedFiles).limit(limit);
  return rows.map(({ key }) => key);
}

export async function forgetRemovedFiles(
  database: D1Database,
  keys: readonly string[],
): Promise<void> {
  await drizzle(database)
    .delete(removedFiles)
    .where(inArray(removedFiles.key, sql`(SELECT value FROM ${valuesOf([...keys])})`));
}
