import {
  domainOf,
  MAILBOX_DELETION_DAYS,
  type ActivityEvent,
  type MailboxId,
  type ManagedMailbox,
  type MessageId,
  type User,
} from '@andoriko/contracts';
import { and, asc, eq, gt, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, mailboxes, mailboxMembers, messages, outbox, users } from '../../db/schema';
import { activityRecord, activityRecordIfChanged, SYSTEM } from '../audit/audit.repository';
import { discardPicture } from '../pictures/pictures.repository';

const DAY = 24 * 60 * 60_000;

/** Todas as caixas, para quem administra. Nunca lê mensagem: isso continua só com os membros. */
export async function listManagedMailboxes(database: D1Database): Promise<ManagedMailbox[]> {
  const rows = await drizzle(database)
    .select({
      id: mailboxes.id,
      name: mailboxes.name,
      picture: mailboxes.picture,
      deletesAt: mailboxes.deletesAt,
      addresses: sql<string>`(SELECT json_group_array(address) FROM
        (SELECT address FROM ${addresses} a WHERE a.mailbox_id = ${mailboxes}.id ORDER BY address))`,
      members: sql<string>`(SELECT json_group_array(json_object('id', id, 'name', name)) FROM
        (SELECT u.id, u.name FROM ${mailboxMembers} mm JOIN ${users} u ON u.id = mm.user_id
          WHERE mm.mailbox_id = ${mailboxes}.id ORDER BY u.name COLLATE NOCASE, u.id))`,
    })
    .from(mailboxes)
    .orderBy(sql`${mailboxes.name} COLLATE NOCASE`, asc(mailboxes.id));
  return rows.map((row) => ({
    ...row,
    addresses: JSON.parse(row.addresses) as string[],
    members: JSON.parse(row.members) as ManagedMailbox['members'],
  }));
}

export interface StoredMailbox {
  id: MailboxId;
  name: string;
  deletesAt: number | null;
}

export async function findMailbox(
  database: D1Database,
  id: MailboxId,
): Promise<StoredMailbox | undefined> {
  const [mailbox] = await drizzle(database)
    .select({ id: mailboxes.id, name: mailboxes.name, deletesAt: mailboxes.deletesAt })
    .from(mailboxes)
    .where(eq(mailboxes.id, id));
  return mailbox;
}

export async function insertMailbox(
  database: D1Database,
  actor: User,
  id: MailboxId,
  name: string,
): Promise<void> {
  await drizzle(database).batch([
    drizzle(database).insert(mailboxes).values({ id, name, createdAt: Date.now() }),
    activityRecord(database, actor, { kind: 'mailbox_created', mailbox: name }),
  ]);
}

export async function renameMailbox(
  database: D1Database,
  actor: User,
  mailbox: StoredMailbox,
  name: string,
): Promise<void> {
  const event = { kind: 'mailbox_renamed', mailbox: mailbox.name, name } as const;
  await drizzle(database).batch([
    drizzle(database)
      .update(mailboxes)
      .set({ name })
      .where(and(eq(mailboxes.id, mailbox.id), ne(mailboxes.name, name))),
    activityRecordIfChanged(database, actor, event),
  ]);
}

/**
 * Fecha a caixa e marca a data de apagar. Devolve `false` se há mensagem por sair: fechada, ninguém
 * conseguiria cancelá-la, e ela sumiria sem aviso no fim do prazo.
 */
export async function closeMailbox(
  database: D1Database,
  actor: User,
  { id, name }: StoredMailbox,
): Promise<boolean> {
  const event = { kind: 'mailbox_status_changed', mailbox: name, status: 'deleting' } as const;
  const [closed] = await drizzle(database).batch([
    drizzle(database)
      .update(mailboxes)
      .set({ deletesAt: Date.now() + MAILBOX_DELETION_DAYS * DAY })
      .where(
        and(
          eq(mailboxes.id, id),
          isNull(mailboxes.deletesAt),
          sql`NOT EXISTS (SELECT 1 FROM ${outbox} o JOIN ${messages} m ON m.id = o.message_id
            WHERE m.mailbox_id = ${id} AND o.status IN ('scheduled', 'sending'))`,
        ),
      ),
    activityRecordIfChanged(database, actor, event),
  ]);
  return closed.meta.changes > 0;
}

/** Só dentro do prazo: depois dele, as mensagens já podem estar sendo apagadas. */
export async function reopenMailbox(
  database: D1Database,
  actor: User,
  { id, name }: StoredMailbox,
): Promise<boolean> {
  const event = { kind: 'mailbox_status_changed', mailbox: name, status: 'active' } as const;
  const [reopened] = await drizzle(database).batch([
    drizzle(database)
      .update(mailboxes)
      .set({ deletesAt: null })
      .where(and(eq(mailboxes.id, id), gt(mailboxes.deletesAt, Date.now()))),
    activityRecordIfChanged(database, actor, event),
  ]);
  return reopened.meta.changes > 0;
}

/** Os domínios que já têm endereço na instalação. */
export async function isKnownDomain(database: D1Database, address: string): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ address: addresses.address })
    .from(addresses)
    .where(
      sql`substr(${addresses.address}, instr(${addresses.address}, '@') + 1) = ${domainOf(address)}`,
    )
    .limit(1);
  return rows.length > 0;
}

/** Devolve `false` se o endereço já é de alguma caixa. */
export async function insertAddress(
  database: D1Database,
  actor: User,
  mailbox: StoredMailbox,
  address: string,
): Promise<boolean> {
  const event = { kind: 'address_added', address, mailbox: mailbox.name } as const;
  const [added] = await drizzle(database).batch([
    drizzle(database)
      .insert(addresses)
      .values({ address, mailboxId: mailbox.id })
      .onConflictDoNothing(),
    activityRecordIfChanged(database, actor, event),
  ]);
  return added.meta.changes > 0;
}

export async function deleteAddress(
  database: D1Database,
  actor: User,
  mailbox: StoredMailbox,
  address: string,
): Promise<void> {
  const event = { kind: 'address_removed', address, mailbox: mailbox.name } as const;
  await drizzle(database).batch([
    drizzle(database)
      .delete(addresses)
      .where(and(eq(addresses.address, address), eq(addresses.mailboxId, mailbox.id))),
    activityRecordIfChanged(database, actor, event),
  ]);
}

/** Dar e tirar acesso às mensagens da caixa. */
export async function changeMember(
  database: D1Database,
  actor: User,
  mailbox: StoredMailbox,
  person: Pick<User, 'id' | 'name'>,
  isMember: boolean,
): Promise<void> {
  const db = drizzle(database);
  const event: ActivityEvent = {
    kind: isMember ? 'member_added' : 'member_removed',
    name: person.name,
    mailbox: mailbox.name,
  };
  await db.batch([
    isMember
      ? db
          .insert(mailboxMembers)
          .values({ mailboxId: mailbox.id, userId: person.id })
          .onConflictDoNothing()
      : db
          .delete(mailboxMembers)
          .where(
            and(eq(mailboxMembers.mailboxId, mailbox.id), eq(mailboxMembers.userId, person.id)),
          ),
    activityRecordIfChanged(database, actor, event),
  ]);
}

export async function findExpiredMailbox(
  database: D1Database,
  now: number,
): Promise<StoredMailbox | undefined> {
  const [mailbox] = await drizzle(database)
    .select({ id: mailboxes.id, name: mailboxes.name, deletesAt: mailboxes.deletesAt })
    .from(mailboxes)
    .where(and(isNotNull(mailboxes.deletesAt), lte(mailboxes.deletesAt, now)))
    .limit(1);
  return mailbox;
}

export async function listMessagesOf(
  database: D1Database,
  mailboxId: MailboxId,
  limit: number,
): Promise<MessageId[]> {
  const rows = await drizzle(database)
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.mailboxId, mailboxId))
    .limit(limit);
  return rows.map(({ id }) => id);
}

export async function deleteMessages(
  database: D1Database,
  mailboxId: MailboxId,
  ids: readonly MessageId[],
): Promise<void> {
  await drizzle(database)
    .delete(messages)
    .where(
      and(
        eq(messages.mailboxId, mailboxId),
        sql`${messages.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
      ),
    );
}

/** Só chamar com a caixa vencida e já sem mensagens. */
export async function deleteMailbox(
  database: D1Database,
  { id, name }: StoredMailbox,
): Promise<void> {
  const where = eq(mailboxes.id, id);
  await drizzle(database).batch([
    discardPicture(database, mailboxes, where),
    drizzle(database).delete(mailboxes).where(where),
    activityRecordIfChanged(database, SYSTEM, { kind: 'mailbox_deleted', mailbox: name }),
  ]);
}
