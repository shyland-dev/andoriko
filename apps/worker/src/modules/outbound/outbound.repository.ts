import type {
  DeliveryStatus,
  DraftId,
  MailboxId,
  MessageId,
  SendFailure,
  SendStatus,
  SuppressionReason,
  ThreadId,
  UserId,
} from '@andoriko/contracts';
import { and, asc, eq, inArray, lt, lte, or, sql, isNull } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';

import {
  addresses,
  attachments,
  drafts,
  mailboxes,
  mailboxMembers,
  messageRecipients,
  messageReferences,
  messages,
  outbox,
} from '../../db/schema';
import { isAccessibleTo } from '../messages/access';
import { field, valuesOf } from '../messages/json-values';
import { messageSearch } from '../messages/messages.repository';
import type { Person } from '../messages/read-message';
import type { OutgoingAttachment, OutgoingMessage } from './send-provider';
import { suppressionChanges } from './suppression.repository';

/** Um arquivo da mensagem. O conteúdo fica no R2. */
export type PendingFile = Omit<OutgoingAttachment, 'content'> & { position: number; size: number };

export type OutgoingRecipient = Person & { kind: 'to' | 'cc' | 'bcc' };

/** A caixa do endereço, se a pessoa puder enviar por ele. */
export async function findSendingMailbox(
  database: D1Database,
  userId: UserId,
  address: string,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .select({ mailboxId: addresses.mailboxId })
    .from(addresses)
    .innerJoin(mailboxMembers, eq(mailboxMembers.mailboxId, addresses.mailboxId))
    .innerJoin(mailboxes, eq(mailboxes.id, addresses.mailboxId))
    .where(
      and(
        eq(addresses.address, address),
        eq(mailboxMembers.userId, userId),
        isNull(mailboxes.deletesAt),
      ),
    );
  return row?.mailboxId;
}

export interface NewOutgoing {
  id: MessageId;
  mailboxId: MailboxId;
  threadId: ThreadId;
  userId: UserId;
  from: Person;
  recipients: OutgoingRecipient[];
  subject: string;
  text: string;
  snippet: string;
  size: number;
  hasHtml: boolean;
  files: Omit<PendingFile, 'position'>[];
  references: string[];
  /** Rascunho de onde a mensagem veio. */
  draftId: DraftId | undefined;
  createdAt: number;
  sendAt: number;
  /** A pessoa marcou a hora. Até lá, a mensagem fica nos agendados. */
  isScheduled: boolean;
}

/**
 * A mensagem já aparece nos enviados, com o estado do envio ao lado. Um rascunho só tem uma
 * mensagem: enviar de novo falha por causa do `fingerprint`, que não se repete.
 */
export async function insertOutgoing(database: D1Database, message: NewOutgoing): Promise<void> {
  const db = drizzle(database);
  const { id, mailboxId, from, recipients, files, references, ...others } = message;
  const { createdAt, sendAt, isScheduled, userId, draftId, ...rest } = others;
  const namesOf = (people: Person[]) =>
    people.map(({ name, address }) => `${name} ${address}`).join(' ');
  // A cópia oculta fica fora da busca: ela revelaria o endereço a quem divide a caixa.
  const visible = recipients.filter(({ kind }) => kind !== 'bcc');
  await db.batch([
    db.insert(messages).values({
      ...rest,
      id,
      mailboxId,
      folder: isScheduled ? 'scheduled' : 'sent',
      fingerprint: draftId === undefined ? `outgoing:${id}` : `draft:${draftId}`,
      fromName: from.name,
      fromAddress: from.address,
      receivedAt: isScheduled ? sendAt : createdAt,
      isRead: true,
    }),
    db.insert(messageRecipients).select(sql`
      SELECT ${id}, key, ${field('kind')}, ${field('name')}, ${field('address')}, NULL, NULL
      FROM ${valuesOf(recipients)}
    `),
    db.insert(messageReferences).select(sql`
      SELECT ${id}, ${mailboxId}, value FROM ${valuesOf(references)}
    `),
    db.insert(attachments).select(sql`
      SELECT ${id}, key, ${field('fileName')}, ${field('contentType')}, ${field('contentId')},
        ${field('isInline')}, ${field('size')}
      FROM ${valuesOf(files)}
    `),
    db.insert(messageSearch).select(sql`
      SELECT seq, subject, ${namesOf([from])}, ${namesOf(visible)}, text,
        ${files.map(({ fileName }) => fileName).join(' ')}
      FROM ${messages} WHERE id = ${id}
    `),
    db
      .insert(outbox)
      .values({ messageId: id, userId, status: 'scheduled', sendAt, changedAt: createdAt }),
    db
      .update(drafts)
      .set({ messageId: id })
      .where(eq(drafts.id, draftId ?? ('' as DraftId))),
  ]);
}

export interface PendingMessage extends Omit<OutgoingMessage, 'id' | 'html' | 'attachments'> {
  /** O HTML fica no R2. */
  hasHtml: boolean;
  files: PendingFile[];
  mailboxId: MailboxId;
  sendAt: number;
  attempts: number;
}

/** Destinatários, mensagens citadas e arquivos, nesta ordem. */
export const contentQueries = (db: DrizzleD1Database, id: MessageId) =>
  [
    db
      .select()
      .from(messageRecipients)
      .where(eq(messageRecipients.messageId, id))
      .orderBy(asc(messageRecipients.position)),
    db
      .select({ rfcId: messageReferences.rfcId })
      .from(messageReferences)
      .where(eq(messageReferences.messageId, id))
      .orderBy(sql`rowid`),
    db
      .select({
        position: attachments.position,
        fileName: attachments.fileName,
        contentType: attachments.contentType,
        contentId: attachments.contentId,
        isInline: attachments.isInline,
        size: attachments.size,
      })
      .from(attachments)
      .where(eq(attachments.messageId, id))
      .orderBy(asc(attachments.position)),
  ] as const;

export function toContent(
  people: (Person & { kind: OutgoingRecipient['kind'] | 'reply_to' })[],
  references: { rfcId: string }[],
  files: PendingFile[],
) {
  const peopleOf = (kind: OutgoingRecipient['kind']) =>
    people.filter((person) => person.kind === kind).map(({ name, address }) => ({ name, address }));
  return {
    to: peopleOf('to'),
    cc: peopleOf('cc'),
    bcc: peopleOf('bcc'),
    references: references.map(({ rfcId }) => rfcId),
    files,
  };
}

/** Uma mensagem que ainda não saiu. */
export async function findPending(
  database: D1Database,
  id: MessageId,
): Promise<PendingMessage | undefined> {
  const db = drizzle(database);
  const [[message], ...content] = await db.batch([
    db
      .select({
        mailboxId: messages.mailboxId,
        from: { name: messages.fromName, address: messages.fromAddress },
        subject: messages.subject,
        text: messages.text,
        hasHtml: messages.hasHtml,
        sendAt: outbox.sendAt,
        attempts: outbox.attempts,
      })
      .from(outbox)
      .innerJoin(messages, eq(messages.id, outbox.messageId))
      .where(and(eq(outbox.messageId, id), eq(outbox.status, 'scheduled'))),
    ...contentQueries(db, id),
  ]);
  return message && { ...message, ...toContent(...content) };
}

/** Uma agendada passa para os enviados com a hora em que saiu, ou em que falhou. */
const leaveScheduled = (now: number) => ({
  folder: sql`CASE ${messages.folder} WHEN 'scheduled' THEN 'sent' ELSE ${messages.folder} END`,
  receivedAt: sql`CASE ${messages.folder} WHEN 'scheduled' THEN ${now} ELSE ${messages.receivedAt} END`,
});

const hasStatus = (id: MessageId, status: SendStatus) =>
  sql`EXISTS (SELECT 1 FROM ${outbox} o WHERE o.message_id = ${id} AND o.status = ${status})`;

/** Reserva o envio. Só uma chamada consegue, mesmo que a fila entregue o aviso duas vezes. */
export async function claimSending(
  database: D1Database,
  id: MessageId,
  now: number,
): Promise<boolean> {
  const db = drizzle(database);
  const [rows] = await db.batch([
    db
      .update(outbox)
      .set({ status: 'sending', changedAt: now })
      .where(and(eq(outbox.messageId, id), eq(outbox.status, 'scheduled'), lte(outbox.sendAt, now)))
      .returning({ id: outbox.messageId }),
    db
      .update(messages)
      .set(leaveScheduled(now))
      .where(and(eq(messages.id, id), hasStatus(id, 'sending'))),
  ]);
  return rows.length > 0;
}

const isSending = (id: MessageId) => and(eq(outbox.messageId, id), eq(outbox.status, 'sending'));

/** Devolve o rascunho de onde a mensagem veio, que deixa de existir. */
export async function markSent(
  database: D1Database,
  id: MessageId,
  rfcId: string | null,
  now: number,
): Promise<DraftId | undefined> {
  const db = drizzle(database);
  const [, , [draft]] = await db.batch([
    db.update(messages).set({ rfcId, sentAt: now }).where(eq(messages.id, id)),
    db
      .update(outbox)
      .set({ status: 'sent', failure: null, providerId: rfcId, changedAt: now })
      .where(isSending(id)),
    db.delete(drafts).where(eq(drafts.messageId, id)).returning({ id: drafts.id }),
  ]);
  return draft?.id;
}

/** A mensagem volta a ficar não lida: é o que leva a falha ao menu. */
export async function markNotSent(
  database: D1Database,
  id: MessageId,
  status: 'failed' | 'unknown',
  failure: SendFailure | null,
  now: number,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db
      .update(messages)
      .set({ isRead: false })
      .where(and(eq(messages.id, id), hasStatus(id, 'sending'))),
    db.update(outbox).set({ status, failure, changedAt: now }).where(isSending(id)),
  ]);
}

export async function postponeSending(
  database: D1Database,
  id: MessageId,
  { failure, attempts, sendAt }: { failure: SendFailure; attempts: number; sendAt: number },
  now: number,
): Promise<void> {
  await drizzle(database)
    .update(outbox)
    .set({ status: 'scheduled', failure, attempts, sendAt, changedAt: now })
    .where(isSending(id));
}

/**
 * Apaga a mensagem que não saiu, e o rascunho dela volta. Num comando só, para não cruzar com
 * `claimSending`. A que está em dúvida fica: ela pode ter chegado.
 */
export async function deleteUnsent(
  database: D1Database,
  userId: UserId,
  id: MessageId,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .delete(messages)
    .where(
      and(
        eq(messages.id, id),
        isAccessibleTo(userId, 'messages'),
        sql`EXISTS (SELECT 1 FROM ${outbox} o
          WHERE o.message_id = ${id} AND o.user_id = ${userId} AND o.status IN ('scheduled', 'failed'))`,
      ),
    )
    .returning({ mailboxId: messages.mailboxId });
  return row?.mailboxId;
}

/** Marca para sair agora o que espera a hora, falhou ou ficou em dúvida. */
export async function requestSending(
  database: D1Database,
  userId: UserId,
  id: MessageId,
  now: number,
): Promise<MailboxId | undefined> {
  const db = drizzle(database);
  const rows = await db
    .update(outbox)
    .set({ status: 'scheduled', failure: null, attempts: 0, sendAt: now, changedAt: now })
    .where(
      and(
        eq(outbox.messageId, id),
        eq(outbox.userId, userId),
        inArray(outbox.status, ['scheduled', 'failed', 'unknown']),
        sql`EXISTS (SELECT 1 FROM ${messages} m
          WHERE m.id = ${id} AND ${isAccessibleTo(userId, 'm')})`,
      ),
    )
    .returning({ id: outbox.messageId });
  if (rows.length === 0) return undefined;
  const [message] = await db
    .select({ mailboxId: messages.mailboxId })
    .from(messages)
    .where(eq(messages.id, id));
  return message?.mailboxId;
}

export async function findOwnSendStatus(
  database: D1Database,
  userId: UserId,
  id: MessageId,
): Promise<SendStatus | undefined> {
  const [row] = await drizzle(database)
    .select({ status: outbox.status })
    .from(outbox)
    .innerJoin(messages, eq(messages.id, outbox.messageId))
    .where(
      and(eq(outbox.messageId, id), eq(outbox.userId, userId), isAccessibleTo(userId, 'messages')),
    );
  return row?.status;
}

/** Encerra o que ficou tempo demais em um estado. Devolve as caixas que mudaram. */
export async function closeStale(
  database: D1Database,
  { interruptedBefore, expiredBefore }: { interruptedBefore: number; expiredBefore: number },
  now: number,
): Promise<MailboxId[]> {
  const db = drizzle(database);
  const isInterrupted = and(eq(outbox.status, 'sending'), lt(outbox.changedAt, interruptedBefore));
  const isExpired = and(eq(outbox.status, 'scheduled'), lt(outbox.sendAt, expiredBefore));
  const [rows] = await db.batch([
    db
      .update(messages)
      .set({ ...leaveScheduled(now), isRead: false })
      .where(
        inArray(
          messages.id,
          db.select({ id: outbox.messageId }).from(outbox).where(or(isInterrupted, isExpired)),
        ),
      )
      .returning({ mailboxId: messages.mailboxId }),
    db
      .update(outbox)
      .set({ status: 'unknown', failure: null, changedAt: now })
      .where(isInterrupted),
    db
      .update(outbox)
      .set({ status: 'failed', failure: 'unavailable', changedAt: now })
      .where(isExpired),
  ]);
  return [...new Set(rows.map(({ mailboxId }) => mailboxId))];
}

/** Mensagens que saem até uma hora, da mais atrasada em diante. */
export async function listDue(
  database: D1Database,
  before: number,
  limit: number,
): Promise<{ id: MessageId; sendAt: number }[]> {
  return drizzle(database)
    .select({ id: outbox.messageId, sendAt: outbox.sendAt })
    .from(outbox)
    .where(and(eq(outbox.status, 'scheduled'), lt(outbox.sendAt, before)))
    .orderBy(outbox.sendAt)
    .limit(limit);
}

export async function isKnownSend(database: D1Database, providerId: string): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ id: outbox.messageId })
    .from(outbox)
    .where(eq(outbox.providerId, providerId));
  return rows.length > 0;
}

/** Um estado só dá lugar a outro mais adiante: aviso repetido ou atrasado não muda o fim. */
const REPLACES: Record<DeliveryStatus, readonly DeliveryStatus[]> = {
  delayed: [],
  delivered: ['delayed'],
  bounced: ['delayed'],
  complained: ['delayed', 'delivered', 'bounced'],
};

/** Devolve a caixa, se algo mudou. */
export async function recordDelivery(
  database: D1Database,
  providerId: string,
  {
    address,
    status,
    detail,
    suppression,
  }: {
    address: string;
    status: DeliveryStatus;
    detail: string;
    /** O endereço entra na lista dos que avisam antes de enviar. */
    suppression?: SuppressionReason | undefined;
  },
): Promise<MailboxId | undefined> {
  const db = drizzle(database);
  const messageId = sql`(SELECT message_id FROM ${outbox} WHERE provider_id = ${providerId})`;
  const isChanging = and(
    sql`${messageRecipients.messageId} = ${messageId}`,
    sql`lower(${messageRecipients.address}) = lower(${address})`,
    sql`(${messageRecipients.deliveryStatus} IS NULL OR ${messageRecipients.deliveryStatus} IN
      (SELECT value FROM ${valuesOf([...REPLACES[status]])}))`,
  );
  const [[message]] = await db.batch([
    db
      .update(messages)
      // Só a devolução pede atenção. Um aviso repetido não desfaz a leitura.
      .set({ isRead: status === 'bounced' ? false : sql`${messages.isRead}` })
      .where(
        inArray(
          messages.id,
          db.select({ id: messageRecipients.messageId }).from(messageRecipients).where(isChanging),
        ),
      )
      .returning({ mailboxId: messages.mailboxId }),
    db
      .update(messageRecipients)
      .set({ deliveryStatus: status, deliveryDetail: detail })
      .where(isChanging),
    ...suppressionChanges(db, address, status, suppression),
  ]);
  return message?.mailboxId;
}
