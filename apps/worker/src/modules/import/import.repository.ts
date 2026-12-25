import type { MailboxId, User } from '@andoriko/contracts';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, inboundDeliveries, messages } from '../../db/schema';
import { activityRecord } from '../audit/audit.repository';
import type { Delivery } from '../inbound/inbound.repository';
import type { ReadMessage } from '../messages/read-message';

/** A mesma mensagem pode já ter chegado pelo endereço da caixa, ou ter sido escrita aqui. */
export async function isInMailbox(
  database: D1Database,
  mailboxId: MailboxId,
  { rfcId, from, subject }: ReadMessage,
): Promise<boolean> {
  if (rfcId === null) return false;
  const rows = await drizzle(database)
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.mailboxId, mailboxId),
        eq(messages.rfcId, rfcId),
        eq(messages.fromAddress, from.address),
        eq(messages.subject, subject),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function isOwnAddress(
  database: D1Database,
  mailboxId: MailboxId,
  address: string,
): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ address: addresses.address })
    .from(addresses)
    .where(and(eq(addresses.mailboxId, mailboxId), eq(addresses.address, address)));
  return rows.length > 0;
}

/** Sem este registro, o cron acharia o original e o entregaria como um e-mail novo. */
export async function registerImport(database: D1Database, delivery: Delivery): Promise<void> {
  await drizzle(database)
    .insert(inboundDeliveries)
    .values({ ...delivery, status: 'imported' });
}

export async function removeImport(database: D1Database, id: string): Promise<void> {
  await drizzle(database).delete(inboundDeliveries).where(eq(inboundDeliveries.id, id));
}

export async function recordImport(
  database: D1Database,
  actor: User,
  mailbox: string,
): Promise<void> {
  await activityRecord(database, actor, { kind: 'mailbox_import_started', mailbox });
}
