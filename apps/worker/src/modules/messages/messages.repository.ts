import type { Filter, MailboxId, MessageId, SpamReason, ThreadId } from '@andoriko/contracts';
import { and, eq, ne, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import {
  attachments,
  inboundDeliveries,
  messageRecipients,
  messageReferences,
  messages,
} from '../../db/schema';
import { applyFilters } from '../filters/match-filter';
import { field, valuesOf } from './json-values';
import type { ReadMessage } from './read-message';

/** Fora do `schema.ts` porque o Drizzle não gera tabela virtual: ela nasce na migration 0009. */
export const messageSearch = sqliteTable('message_search', {
  rowid: integer('rowid'),
  subject: text('subject'),
  sender: text('sender'),
  recipients: text('recipients'),
  body: text('body'),
  files: text('files'),
});

export async function isDuplicate(
  database: D1Database,
  id: string,
  fingerprint: string,
): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.fingerprint, fingerprint), ne(messages.id, id as MessageId)));
  return rows.length > 0;
}

/**
 * Conversas ligadas a esta mensagem: as que têm uma mensagem citada por ela, as que citam as mesmas
 * mensagens e as que citam a própria mensagem, quando a resposta chegou primeiro.
 */
export async function findRelatedThreads(
  database: D1Database,
  mailboxId: MailboxId,
  { rfcId, references }: Pick<ReadMessage, 'rfcId' | 'references'>,
): Promise<ThreadId[]> {
  const related = [...references, ...(rfcId === null ? [] : [rfcId])];
  if (related.length === 0) return [];
  const rows = await drizzle(database).all<{ threadId: ThreadId }>(sql`
    SELECT thread_id AS threadId FROM ${messages}
    WHERE mailbox_id = ${mailboxId} AND rfc_id IN (SELECT value FROM ${valuesOf(references)})
    UNION
    SELECT m.thread_id FROM ${messageReferences} r JOIN ${messages} m ON m.id = r.message_id
    WHERE r.mailbox_id = ${mailboxId} AND r.rfc_id IN (SELECT value FROM ${valuesOf(related)})
    ORDER BY threadId
  `);
  return rows.map(({ threadId }) => threadId);
}

export interface NewMessage {
  id: MessageId;
  mailboxId: MailboxId;
  threadId: ThreadId;
  /** Conversas que esta mensagem une à dela. */
  mergedThreads: ThreadId[];
  receivedAt: number;
  size: number;
}

/** Onde a mensagem entra. Uma que acabou de chegar vai para a caixa de entrada, sem ler. */
export interface MessageState {
  folder: 'inbox' | 'archive' | 'sent' | 'spam' | 'trash';
  isRead: boolean;
  isStarred: boolean;
  spamReasons?: SpamReason[];
}
export const ARRIVED: MessageState = { folder: 'inbox', isRead: false, isStarred: false };

const UNREADABLE = {
  rfcId: null,
  subject: '',
  snippet: '',
  text: '',
  sentAt: null,
  isUnreadable: true,
};

/**
 * Grava tudo de uma vez e conclui a entrega. Nos `select`, a ordem das colunas é a da tabela.
 * Sem `content`, a mensagem aparece como ilegível. Os filtros vão no mesmo lote: ela nunca fica pela
 * metade nem aparece antes no lugar errado.
 */
export async function insertMessage(
  database: D1Database,
  { mergedThreads, ...message }: NewMessage,
  content: ReadMessage | undefined,
  state = ARRIVED,
  filters: readonly Filter[] = [],
): Promise<void> {
  const db = drizzle(database);
  const { id, mailboxId, threadId } = message;
  const recipients = content?.recipients ?? [];
  const files = content?.attachments ?? [];
  const namesOf = (people: { name: string; address: string }[]) =>
    people.map(({ name, address }) => `${name} ${address}`).join(' ');
  const senders = [
    ...(content ? [content.from] : []),
    ...recipients.filter(({ kind }) => kind === 'reply_to'),
  ];
  const receivers = recipients.filter(({ kind }) => kind !== 'reply_to');
  await db.batch([
    db.insert(messages).values({
      ...message,
      ...state,
      fromName: content?.from.name ?? '',
      fromAddress: content?.from.address ?? '',
      hasHtml: content?.html != null,
      ...(content
        ? {
            rfcId: content.rfcId,
            fingerprint: content.fingerprint,
            subject: content.subject,
            snippet: content.snippet,
            text: content.text,
            sentAt: content.sentAt,
            isTruncated: content.isTruncated,
            spf: content.spf,
            dkim: content.dkim,
            dmarc: content.dmarc,
          }
        : { ...UNREADABLE, fingerprint: `unreadable:${id}` }),
    }),
    db
      .update(messages)
      .set({ threadId })
      .where(
        and(
          eq(messages.mailboxId, mailboxId),
          sql`${messages.threadId} IN (SELECT value FROM ${valuesOf(mergedThreads)})`,
        ),
      ),
    db.insert(messageRecipients).select(sql`
      SELECT ${id}, key, ${field('kind')}, ${field('name')}, ${field('address')}, NULL, NULL
      FROM ${valuesOf(recipients)}
    `),
    db.insert(messageReferences).select(sql`
      SELECT ${id}, ${mailboxId}, value FROM ${valuesOf(content?.references ?? [])}
    `),
    db.insert(attachments).select(sql`
      SELECT ${id}, key, ${field('fileName')}, ${field('contentType')}, ${field('contentId')},
        ${field('isInline')}, ${field('size')}
      FROM ${valuesOf(files.map(({ content: file, ...rest }) => ({ ...rest, size: sizeOf(file) })))}
    `),
    db.insert(messageSearch).select(sql`
      SELECT seq, subject, ${namesOf(senders)}, ${namesOf(receivers)}, text, ${files.map(({ fileName }) => fileName).join(' ')}
      FROM ${messages} WHERE id = ${id}
    `),
    db
      .update(inboundDeliveries)
      .set({ status: 'processed' })
      .where(and(eq(inboundDeliveries.id, id), ne(inboundDeliveries.status, 'imported'))),
    ...(filters.length > 0 ? [applyFilters(db, id, filters)] : []),
  ]);
}

/** Ainda está na caixa de entrada, sem ler. */
export async function isWaiting(database: D1Database, id: MessageId): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, id), eq(messages.folder, 'inbox'), eq(messages.isRead, false)));
  return rows.length > 0;
}

const sizeOf = (content: string | ArrayBuffer | Uint8Array) =>
  typeof content === 'string' ? content.length : content.byteLength;
