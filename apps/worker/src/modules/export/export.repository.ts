import type { MailboxId, MessageId, User, UserId } from '@andoriko/contracts';
import { and, asc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { mailboxes, mailboxMembers, messages, outbox } from '../../db/schema';
import { activityRecord } from '../audit/audit.repository';
import { isAccessibleTo } from '../messages/access';
import { contentQueries, toContent } from '../outbound/outbound.repository';

const PAGE = 200;

export async function findMailboxName(
  database: D1Database,
  userId: UserId,
  id: MailboxId,
): Promise<string | undefined> {
  const [row] = await drizzle(database)
    .select({ name: mailboxes.name })
    .from(mailboxMembers)
    .innerJoin(mailboxes, eq(mailboxes.id, mailboxMembers.mailboxId))
    .where(
      and(eq(mailboxes.id, id), eq(mailboxMembers.userId, userId), isNull(mailboxes.deletesAt)),
    );
  return row?.name;
}

/** Tudo o que está na caixa depois de `after`, menos o que ainda não saiu. */
export async function listForExport(
  database: D1Database,
  userId: UserId,
  mailboxId: MailboxId,
  after: number,
) {
  return drizzle(database)
    .select({
      seq: messages.seq,
      id: messages.id,
      folder: messages.folder,
      isRead: messages.isRead,
      isStarred: messages.isStarred,
      fromAddress: messages.fromAddress,
      receivedAt: messages.receivedAt,
      /** Só as escritas aqui têm um envio, e elas não têm original. */
      sendStatus: outbox.status,
    })
    .from(messages)
    .leftJoin(outbox, eq(outbox.messageId, messages.id))
    .where(
      and(
        eq(messages.mailboxId, mailboxId),
        isAccessibleTo(userId, 'messages'),
        gt(messages.seq, after),
        or(isNull(outbox.status), ne(outbox.status, 'scheduled')),
      ),
    )
    .orderBy(asc(messages.seq))
    .limit(PAGE);
}
export type ExportedMessage = Awaited<ReturnType<typeof listForExport>>[number];

/** O bastante para montar de novo uma mensagem sem original. */
export async function findContent(database: D1Database, id: MessageId) {
  const db = drizzle(database);
  const [[message], ...content] = await db.batch([
    db
      .select({
        from: { name: messages.fromName, address: messages.fromAddress },
        subject: messages.subject,
        text: messages.text,
        hasHtml: messages.hasHtml,
        rfcId: messages.rfcId,
        sentAt: messages.sentAt,
        receivedAt: messages.receivedAt,
      })
      .from(messages)
      .where(eq(messages.id, id)),
    ...contentQueries(db, id),
  ]);
  return message && { ...message, ...toContent(...content) };
}

export async function recordExport(
  database: D1Database,
  actor: User,
  mailbox: string,
): Promise<void> {
  await activityRecord(database, actor, { kind: 'mailbox_exported', mailbox });
}
