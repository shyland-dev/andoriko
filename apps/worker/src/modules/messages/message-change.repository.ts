import {
  MAX_CHANGED_MESSAGES,
  type Folder,
  type MailboxId,
  type MessageChange,
  type MessageChangeRequest,
  type MessageChangeResult,
  type MessageId,
  type MessageTarget,
  type TargetFolder,
  type UserId,
} from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { messages, outbox } from '../../db/schema';
import { isAccessibleTo } from './access';
import { isInView } from './view';

const listOf = (ids: string[]) => sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;

function isTarget(target: MessageTarget): SQL {
  if ('messageIds' in target) return sql`m.id IN ${listOf(target.messageIds)}`;
  if ('threadIds' in target) {
    return sql`m.thread_id IN ${listOf(target.threadIds)} AND ${isInView(target.view, 'm')}`;
  }
  const { view, mailboxId, until } = target;
  const inMailbox = mailboxId === undefined ? sql`` : sql`AND m.mailbox_id = ${mailboxId}`;
  return sql`${isInView(view, 'm')} AND m.received_at <= ${until} ${inMailbox}`;
}

/** Uma enviada nunca entra na caixa de entrada nem no arquivo: ela volta para os enviados. */
function folderFor(folder: TargetFolder): SQL {
  const own = folder === 'spam' || folder === 'trash' ? folder : 'sent';
  return sql`CASE WHEN EXISTS (SELECT 1 FROM ${outbox} o WHERE o.message_id = m.id)
    THEN ${own} ELSE ${folder} END`;
}

/** Coluna e valor de cada mudança, e como descrever o valor anterior. */
function columnOf(change: MessageChange) {
  if ('folder' in change) {
    const undo = (old: unknown) => ({ folder: old === 'sent' ? 'inbox' : old }) as MessageChange;
    return { column: sql.raw('folder'), value: folderFor(change.folder), undo };
  }
  if ('isRead' in change) {
    const undo = (old: unknown): MessageChange => ({ isRead: old === 1 });
    return { column: sql.raw('is_read'), value: Number(change.isRead), undo };
  }
  const undo = (old: unknown): MessageChange => ({ isStarred: old === 1 });
  return { column: sql.raw('is_starred'), value: Number(change.isStarred), undo };
}

/**
 * Altera só o que está diferente, para o desfazer não mexer no que já estava assim. Diz também em
 * que caixas algo mudou e de que pasta cada mensagem saiu.
 */
export async function changeMessages(
  database: D1Database,
  userId: UserId,
  { change, target }: MessageChangeRequest,
): Promise<{
  result: MessageChangeResult;
  mailboxIds: MailboxId[];
  moved: { id: MessageId; from: Folder }[];
}> {
  const db = drizzle(database);
  const { column, value, undo } = columnOf(change);
  // Uma agendada sairia mesmo na lixeira. Para ela não sair, é preciso cancelar o envio.
  const canChange = 'folder' in change ? sql`AND m.folder <> 'scheduled'` : sql``;
  const found = await db.all<{ id: MessageId; mailboxId: MailboxId; old: unknown }>(sql`
    SELECT m.id, m.mailbox_id AS mailboxId, m.${column} AS old FROM ${messages} m
    WHERE ${isAccessibleTo(userId, 'm')} AND ${isTarget(target)} AND m.${column} <> ${value} ${canChange}
    LIMIT ${MAX_CHANGED_MESSAGES + 1}
  `);
  const changed = found.slice(0, MAX_CHANGED_MESSAGES);
  if (changed.length > 0) {
    await db.run(sql`
      UPDATE ${messages} AS m SET ${column} = ${value}
      WHERE m.id IN ${listOf(changed.map(({ id }) => id))} AND ${isAccessibleTo(userId, 'm')}
    `);
  }
  const previous = Map.groupBy(changed, ({ old }) => old);
  const result = {
    undo: [...previous].map(([old, rows]) => ({
      change: undo(old),
      target: { messageIds: rows.map(({ id }) => id) },
    })),
    hasMore: found.length > MAX_CHANGED_MESSAGES,
  };
  return {
    result,
    mailboxIds: [...new Set(changed.map(({ mailboxId }) => mailboxId))],
    moved: 'folder' in change ? changed.map(({ id, old }) => ({ id, from: old as Folder })) : [],
  };
}
