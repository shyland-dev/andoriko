import type { Attachment, Message, MessageId, Thread, ThreadId, UserId } from '@andoriko/contracts';
import { isRiskyFile } from '@andoriko/core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import {
  attachments,
  drafts,
  messageRecipients,
  messageReferences,
  messages,
  outbox,
} from '../../db/schema';
import { senderPicture } from '../pictures/pictures.repository';
import { isAccessibleTo } from './access';
import { isSenderTrustedBy } from './trusted-senders.repository';

export const MAX_THREAD_MESSAGES = 200;

const summary = {
  id: messages.id,
  threadId: messages.threadId,
  mailboxId: messages.mailboxId,
  folder: messages.folder,
  from: { name: messages.fromName, address: messages.fromAddress },
  subject: messages.subject,
  snippet: messages.snippet,
  size: messages.size,
  sentAt: messages.sentAt,
  receivedAt: messages.receivedAt,
  isRead: messages.isRead,
  isStarred: messages.isStarred,
  isUnreadable: messages.isUnreadable,
  spamReasons: messages.spamReasons,
  authentication: { spf: messages.spf, dkim: messages.dkim, dmarc: messages.dmarc },
};

const toAttachment = ({
  position,
  fileName,
  contentType,
  contentId,
  isInline,
  size,
}: typeof attachments.$inferSelect): Attachment => ({
  position,
  fileName,
  contentType,
  contentId,
  isInline,
  isRisky: isRiskyFile(fileName),
  size,
});

export async function findThread(
  database: D1Database,
  userId: UserId,
  threadId: ThreadId,
): Promise<Thread | undefined> {
  const db = drizzle(database);
  const rows = await db
    .select({ ...summary, senderPicture, isSenderTrusted: isSenderTrustedBy(userId) })
    .from(messages)
    .where(and(eq(messages.threadId, threadId), isAccessibleTo(userId, 'messages')))
    .orderBy(desc(messages.receivedAt), desc(messages.id))
    .limit(MAX_THREAD_MESSAGES + 1);
  if (rows.length === 0) return undefined;

  const shown = rows.slice(0, MAX_THREAD_MESSAGES).reverse();
  // Estes ids já passaram pela regra de acesso.
  const ids = sql`(SELECT value FROM json_each(${JSON.stringify(shown.map(({ id }) => id))}))`;
  const [people, files, sends] = await db.batch([
    db
      .select()
      .from(messageRecipients)
      .where(sql`${messageRecipients.messageId} IN ${ids}`)
      .orderBy(asc(messageRecipients.position)),
    db
      .select()
      .from(attachments)
      .where(sql`${attachments.messageId} IN ${ids}`)
      .orderBy(asc(attachments.position)),
    db
      .select({
        messageId: outbox.messageId,
        userId: outbox.userId,
        status: outbox.status,
        sendAt: outbox.sendAt,
        failure: outbox.failure,
        draftId: drafts.id,
      })
      .from(outbox)
      .leftJoin(drafts, and(eq(drafts.messageId, outbox.messageId), eq(drafts.userId, userId)))
      .where(sql`${outbox.messageId} IN ${ids}`),
  ]);
  const peopleOf = Map.groupBy(people, ({ messageId }) => messageId);
  const sendOf = new Map(sends.map((send) => [send.messageId, send]));
  const filesOf = Map.groupBy(files, ({ messageId }) => messageId);
  return {
    isTruncated: rows.length > MAX_THREAD_MESSAGES,
    messages: shown.map((message): Message => {
      const send = sendOf.get(message.id);
      return {
        ...message,
        spamReasons: message.spamReasons ?? [],
        outgoing: send
          ? {
              status: send.status,
              sendAt: send.sendAt,
              failure: send.failure,
              draftId: send.draftId,
            }
          : null,
        recipients: (peopleOf.get(message.id) ?? [])
          .filter(({ kind }) => kind !== 'bcc' || send?.userId === userId)
          .map(({ kind, name, address, deliveryStatus, deliveryDetail }) => ({
            kind,
            name,
            address,
            delivery: deliveryStatus && { status: deliveryStatus, detail: deliveryDetail ?? '' },
          })),
        attachments: (filesOf.get(message.id) ?? []).map(toAttachment),
      };
    }),
  };
}

const ownMessage = (userId: UserId, id: MessageId) =>
  and(eq(messages.id, id), isAccessibleTo(userId, 'messages'));

export async function findMessageText(database: D1Database, userId: UserId, id: MessageId) {
  const [message] = await drizzle(database)
    .select({ text: messages.text, hasHtml: messages.hasHtml, isTruncated: messages.isTruncated })
    .from(messages)
    .where(ownMessage(userId, id));
  return message;
}

export async function canReadMessage(
  database: D1Database,
  userId: UserId,
  id: MessageId,
): Promise<boolean> {
  return (await findMessageText(database, userId, id)) !== undefined;
}

export async function findAttachment(
  database: D1Database,
  userId: UserId,
  id: MessageId,
  position: number,
) {
  const [file] = await drizzle(database)
    .select({ fileName: attachments.fileName, contentType: attachments.contentType })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(and(ownMessage(userId, id), eq(attachments.position, position)));
  return file;
}

export async function findSourceAttachments(
  database: D1Database,
  userId: UserId,
  id: MessageId,
): Promise<Attachment[]> {
  const rows = await drizzle(database)
    .select({ file: attachments })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(ownMessage(userId, id))
    .orderBy(asc(attachments.position));
  return rows.map(({ file }) => toAttachment(file));
}

/** O que é preciso para responder ou encaminhar. */
export async function findSource(database: D1Database, userId: UserId, id: MessageId) {
  const db = drizzle(database);
  const [message] = await db
    .select({
      id: messages.id,
      mailboxId: messages.mailboxId,
      threadId: messages.threadId,
      rfcId: messages.rfcId,
      text: messages.text,
      hasHtml: messages.hasHtml,
    })
    .from(messages)
    .where(ownMessage(userId, id));
  if (message === undefined) return undefined;
  const [references, files] = await db.batch([
    db
      .select({ rfcId: messageReferences.rfcId })
      .from(messageReferences)
      .where(eq(messageReferences.messageId, id))
      // A ordem em que foram gravadas é a do cabeçalho.
      .orderBy(sql`rowid`),
    db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, id))
      .orderBy(asc(attachments.position)),
  ]);
  return {
    ...message,
    references: references.map(({ rfcId }) => rfcId),
    attachments: files.map(({ position, fileName, contentType, contentId, isInline, size }) => ({
      position,
      fileName,
      contentType,
      contentId,
      isInline,
      size,
    })),
  };
}
export type SourceMessage = NonNullable<Awaited<ReturnType<typeof findSource>>>;
