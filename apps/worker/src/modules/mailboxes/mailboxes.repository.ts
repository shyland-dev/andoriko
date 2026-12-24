import type { Mailbox, MailboxId, UserId } from '@andoriko/contracts';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, mailboxes, mailboxMembers, messages } from '../../db/schema';

/** Os endereços são gravados em minúsculas, e quem envia pode usar qualquer caixa. */
export async function findMailboxByAddress(
  database: D1Database,
  address: string,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .select({ mailboxId: addresses.mailboxId })
    .from(addresses)
    .where(eq(addresses.address, address.toLowerCase()));
  return row?.mailboxId;
}

/** Quem acessa ao menos uma das caixas. */
export async function listMembers(
  database: D1Database,
  mailboxIds: readonly MailboxId[],
): Promise<UserId[]> {
  const ids = sql`(SELECT value FROM json_each(${JSON.stringify(mailboxIds)}))`;
  const rows = await drizzle(database)
    .selectDistinct({ userId: mailboxMembers.userId })
    .from(mailboxMembers)
    .where(inArray(mailboxMembers.mailboxId, ids));
  return rows.map(({ userId }) => userId);
}

export async function listMailboxes(database: D1Database, userId: UserId): Promise<Mailbox[]> {
  const unreadIn = (folder: 'inbox' | 'spam') =>
    sql<number>`(SELECT count(*) FROM ${messages} m
      WHERE m.mailbox_id = ${mailboxes}.id AND m.folder = ${folder} AND m.is_read = 0)`;
  const rows = await drizzle(database)
    .select({
      id: mailboxes.id,
      name: mailboxes.name,
      addresses: sql<string>`(SELECT json_group_array(address) FROM
        (SELECT address FROM ${addresses} a WHERE a.mailbox_id = ${mailboxes}.id ORDER BY address))`,
      inbox: unreadIn('inbox'),
      spam: unreadIn('spam'),
    })
    .from(mailboxMembers)
    .innerJoin(mailboxes, eq(mailboxes.id, mailboxMembers.mailboxId))
    .where(eq(mailboxMembers.userId, userId))
    .orderBy(asc(mailboxes.name), asc(mailboxes.id));
  return rows.map(({ inbox, spam, ...mailbox }) => ({
    ...mailbox,
    addresses: JSON.parse(mailbox.addresses) as string[],
    unread: { inbox, spam },
  }));
}
