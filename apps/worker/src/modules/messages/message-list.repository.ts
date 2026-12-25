import type { MessageListQuery, MessagePage, MessageRow, UserId } from '@andoriko/contracts';
import type { SearchFilter, SearchQuery } from '@andoriko/core';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { attachments, mailboxMembers, messageRecipients, messages, outbox } from '../../db/schema';
import { isAccessibleTo } from './access';
import { hasText, isMatch } from './match';
import { hasSendProblem } from './send-problem';
import { isInView } from './view';

export const PAGE_SIZE = 50;
const MAX_PEOPLE = 5;
const UNREAD: SearchFilter = { kind: 'read', value: false };
const NOTHING = sql.raw('');
/** Sem isto, o SQLite troca este índice pelo de não lidas e lê a pasta inteira a cada linha. */
const BY_THREAD = sql.raw('INDEXED BY messages_thread_idx');

/** Ainda permite chegar pelo número da linha, que é o que o índice de busca devolve. */
const NOT_INDEXED = sql.raw('NOT INDEXED');

type StoredRow = Omit<MessageRow, 'people' | 'isStarred' | 'hasAttachments' | 'isUnreadable'> & {
  people: string;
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
  search: SearchQuery = { terms: [], filters: unread === undefined ? [] : [UNREAD] },
): Promise<MessagePage> {
  const byThread = groupBy === 'threads';
  const [time = '', id = ''] = cursor?.split('_') ?? [];
  const inThread = (table: string, of: string) =>
    sql.raw(`${table}.mailbox_id = ${of}.mailbox_id AND ${table}.thread_id = ${of}.thread_id`);
  /** As mensagens que uma linha representa. */
  const rowMessages = sql`${messages} r ${byThread ? BY_THREAD : NOTHING}`;
  const inRow = byThread ? sql`${inThread('r', 'm')} AND ${isInView(view, 'r')}` : sql`r.id = m.id`;
  /** Uma falha aparece em qualquer lista onde a conversa esteja. */
  const inSent = byThread ? sql`${inThread('r', 'm')} AND r.folder = 'sent'` : sql`r.id = m.id`;
  // Nos enviados, importa para quem foi. A cópia oculta fica de fora: outra pessoa pode ver a caixa.
  const isSent = view === 'sent' || view === 'scheduled';
  const person = sql.raw(
    isSent
      ? "coalesce(nullif(p.name, ''), p.address)"
      : "coalesce(nullif(r.from_name, ''), r.from_address)",
  );
  const rowPeople = isSent
    ? sql`${rowMessages} JOIN ${messageRecipients} p ON p.message_id = r.id AND p.kind IN ('to', 'cc')`
    : rowMessages;
  const isFiltered = search.terms.length + search.filters.length > 0;
  // Com texto, parte do que o índice de busca achou. Sem ele, percorre a lista por data.
  const fromText = hasText(search);
  const inMailbox = (table: string) =>
    mailboxId === undefined ? NOTHING : sql`AND ${sql.raw(table)}.mailbox_id = ${mailboxId}`;
  // Sem depender da linha de fora: o SQLite refaz a cada linha a subconsulta que depende.
  const matches = byThread
    ? sql`c.thread_id IN (SELECT h.thread_id FROM ${messages} h ${fromText ? NOT_INDEXED : NOTHING}
        WHERE ${isAccessibleTo(userId, 'h')} ${inMailbox('h')} AND ${isInView(view, 'h')}
          AND ${isMatch(search, 'h')})`
    : isMatch(search, 'c');
  const candidates = sql`${messages} c ${fromText ? (byThread ? BY_THREAD : NOT_INDEXED) : NOTHING}`;

  const rows = await drizzle(database).all<StoredRow>(sql`
    SELECT m.id, m.thread_id AS threadId, m.mailbox_id AS mailboxId, m.folder, m.subject, m.snippet,
      m.received_at AS receivedAt, m.is_unreadable AS isUnreadable,
      (SELECT count(*) FROM ${rowMessages} WHERE ${inRow}) AS messageCount,
      (SELECT count(*) FROM ${rowMessages} WHERE ${inRow} AND r.is_read = 0) AS unreadCount,
      EXISTS (SELECT 1 FROM ${rowMessages} WHERE ${inRow} AND r.is_starred = 1) AS isStarred,
      EXISTS (SELECT 1 FROM ${rowMessages} JOIN ${attachments} a ON a.message_id = r.id
        WHERE ${inRow}) AS hasAttachments,
      (SELECT CASE o.status WHEN 'sent' THEN 'bounced' ELSE o.status END
        FROM ${rowMessages} JOIN ${outbox} o ON o.message_id = r.id
        WHERE ${inSent} AND ${hasSendProblem(userId)}
        ORDER BY o.status LIMIT 1) AS problem,
      (SELECT json_group_array(person) FROM (
        SELECT ${person} AS person
        FROM ${rowPeople} WHERE ${inRow}
        GROUP BY person ORDER BY max(r.received_at) DESC LIMIT ${MAX_PEOPLE}
      )) AS people
    FROM ${mailboxMembers} mm JOIN ${messages} m ON m.id IN (
      SELECT c.id FROM ${candidates}
      WHERE c.mailbox_id = mm.mailbox_id AND ${isInView(view, 'c')}
        ${cursor === undefined ? NOTHING : sql`AND (c.received_at, c.id) < (${Number(time)}, ${id})`}
        ${isFiltered ? sql`AND ${matches}` : NOTHING}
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
      ${inMailbox('mm')}
    ORDER BY m.received_at DESC, m.id DESC LIMIT ${PAGE_SIZE + 1}
  `);

  const page = rows.slice(0, PAGE_SIZE).map((row) => ({
    ...row,
    people: (JSON.parse(row.people) as string[]).reverse(),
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
