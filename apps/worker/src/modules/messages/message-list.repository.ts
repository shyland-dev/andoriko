import type { MessageListQuery, MessagePage, MessageRow, UserId } from '@andoriko/contracts';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { attachments, mailboxMembers, messages } from '../../db/schema';
import { isAccessibleTo } from './access';
import { isInView } from './view';

export const PAGE_SIZE = 50;
const MAX_SENDERS = 5;
const NOTHING = sql.raw('');
/** Sem isto, o SQLite troca este índice pelo de não lidas e lê a pasta inteira a cada linha. */
const BY_THREAD = sql.raw('INDEXED BY messages_thread_idx');

type StoredRow = Omit<MessageRow, 'senders' | 'isStarred' | 'hasAttachments' | 'isUnreadable'> & {
  senders: string;
  isStarred: number;
  hasAttachments: number;
  isUnreadable: number;
};

/**
 * Uma página da lista. Cada caixa procura as suas mais recentes pelo índice e para ao completar a
 * página: juntar as caixas antes de ordenar leria todas as mensagens.
 */
export async function listMessages(
  database: D1Database,
  userId: UserId,
  { view, mailboxId, groupBy, unread, cursor }: MessageListQuery,
): Promise<MessagePage> {
  const byThread = groupBy === 'threads';
  const [time = '', id = ''] = cursor?.split('_') ?? [];
  const inThread = (table: string, of: string) =>
    sql.raw(`${table}.mailbox_id = ${of}.mailbox_id AND ${table}.thread_id = ${of}.thread_id`);
  /** As mensagens que uma linha representa. */
  const rowMessages = sql`${messages} r ${byThread ? BY_THREAD : NOTHING}`;
  const inRow = byThread ? sql`${inThread('r', 'm')} AND ${isInView(view, 'r')}` : sql`r.id = m.id`;
  const hasUnread = byThread
    ? sql`c.thread_id IN (SELECT u.thread_id FROM ${messages} u
        WHERE u.mailbox_id = mm.mailbox_id AND ${isInView(view, 'u')} AND u.is_read = 0)`
    : sql`c.is_read = 0`;

  const rows = await drizzle(database).all<StoredRow>(sql`
    SELECT m.id, m.thread_id AS threadId, m.mailbox_id AS mailboxId, m.folder, m.subject, m.snippet,
      m.received_at AS receivedAt, m.is_unreadable AS isUnreadable,
      (SELECT count(*) FROM ${rowMessages} WHERE ${inRow}) AS messageCount,
      (SELECT count(*) FROM ${rowMessages} WHERE ${inRow} AND r.is_read = 0) AS unreadCount,
      EXISTS (SELECT 1 FROM ${rowMessages} WHERE ${inRow} AND r.is_starred = 1) AS isStarred,
      EXISTS (SELECT 1 FROM ${rowMessages} JOIN ${attachments} a ON a.message_id = r.id
        WHERE ${inRow}) AS hasAttachments,
      (SELECT json_group_array(sender) FROM (
        SELECT coalesce(nullif(r.from_name, ''), r.from_address) AS sender
        FROM ${rowMessages} WHERE ${inRow}
        GROUP BY sender ORDER BY max(r.received_at) DESC LIMIT ${MAX_SENDERS}
      )) AS senders
    FROM ${mailboxMembers} mm JOIN ${messages} m ON m.id IN (
      SELECT c.id FROM ${messages} c
      WHERE c.mailbox_id = mm.mailbox_id AND ${isInView(view, 'c')}
        ${cursor === undefined ? NOTHING : sql`AND (c.received_at, c.id) < (${Number(time)}, ${id})`}
        ${unread === undefined ? NOTHING : sql`AND ${hasUnread}`}
        ${
          byThread
            ? sql`AND NOT EXISTS (SELECT 1 FROM ${messages} n ${BY_THREAD}
                WHERE ${inThread('n', 'c')} AND ${isInView(view, 'n')}
                  AND (n.received_at, n.id) > (c.received_at, c.id))`
            : NOTHING
        }
      ORDER BY c.received_at DESC, c.id DESC LIMIT ${PAGE_SIZE + 1}
    )
    WHERE mm.user_id = ${userId} AND ${isAccessibleTo(userId, 'm')}
      ${mailboxId === undefined ? NOTHING : sql`AND mm.mailbox_id = ${mailboxId}`}
    ORDER BY m.received_at DESC, m.id DESC LIMIT ${PAGE_SIZE + 1}
  `);

  const page = rows.slice(0, PAGE_SIZE).map((row) => ({
    ...row,
    senders: (JSON.parse(row.senders) as string[]).reverse(),
    isStarred: row.isStarred === 1,
    hasAttachments: row.hasAttachments === 1,
    isUnreadable: row.isUnreadable === 1,
  }));
  const last = page.at(-1);
  const hasMore = rows.length > PAGE_SIZE && last !== undefined;
  return {
    messages: page,
    nextCursor: hasMore ? `${last.receivedAt.toString()}_${last.id}` : null,
  };
}
