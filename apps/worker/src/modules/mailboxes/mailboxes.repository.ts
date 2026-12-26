import type { Mailbox, MailboxId, UserId, WrittenBody } from '@andoriko/contracts';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, mailboxes, mailboxMembers, messages, outbox } from '../../db/schema';
import { hasSendProblem } from '../messages/send-problem';

/**
 * `nome+etiqueta@` é da caixa de `nome@`. Os endereços são gravados em minúsculas, e quem envia pode
 * usar qualquer caixa.
 */
const withoutTag = (address: string) => address.toLowerCase().replace(/\+[^@]*(?=@)/, '');

/**
 * Uma caixa em exclusão não recebe: recusar avisa quem enviou.
 */
export async function findMailboxByAddress(
  database: D1Database,
  address: string,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .select({ mailboxId: addresses.mailboxId })
    .from(addresses)
    .innerJoin(mailboxes, eq(mailboxes.id, addresses.mailboxId))
    .where(and(eq(addresses.address, withoutTag(address)), isNull(mailboxes.deletesAt)));
  return row?.mailboxId;
}

/**
 * A caixa de um e-mail já aceito. Vale também para a que fechou enquanto ele estava na fila: quem
 * enviou não será mais avisado, e a caixa ainda pode voltar.
 */
export async function findAcceptedMailbox(
  database: D1Database,
  address: string,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .select({ mailboxId: addresses.mailboxId })
    .from(addresses)
    .where(eq(addresses.address, withoutTag(address)));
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
      signature: mailboxMembers.signature,
      spamLevel: mailboxes.spamLevel,
      trashDays: mailboxes.trashDays,
      spamDays: mailboxes.spamDays,
      addresses: sql<string>`(SELECT json_group_array(address) FROM
        (SELECT address FROM ${addresses} a WHERE a.mailbox_id = ${mailboxes}.id ORDER BY address))`,
      inbox: unreadIn('inbox'),
      spam: unreadIn('spam'),
      problems: sql<number>`(SELECT count(*) FROM ${messages} m
        JOIN ${outbox} o ON o.message_id = m.id
        WHERE m.mailbox_id = ${mailboxes}.id AND m.folder = 'sent' AND m.is_read = 0
          AND ${hasSendProblem(userId)})`,
    })
    .from(mailboxMembers)
    .innerJoin(mailboxes, eq(mailboxes.id, mailboxMembers.mailboxId))
    .where(and(eq(mailboxMembers.userId, userId), isNull(mailboxes.deletesAt)))
    .orderBy(asc(mailboxes.name), asc(mailboxes.id));
  return rows.map(({ inbox, spam, trashDays, spamDays, ...mailbox }) => ({
    ...mailbox,
    retention: { trash: trashDays, spam: spamDays },
    addresses: JSON.parse(mailbox.addresses) as string[],
    unread: { inbox, spam },
  }));
}

/** Só muda a da própria pessoa. Devolve `false` se ela não acessa a caixa. */
export async function updateSignature(
  database: D1Database,
  userId: UserId,
  mailboxId: MailboxId,
  signature: WrittenBody,
): Promise<boolean> {
  const rows = await drizzle(database)
    .update(mailboxMembers)
    .set({ signature })
    .where(
      and(
        eq(mailboxMembers.mailboxId, mailboxId),
        eq(mailboxMembers.userId, userId),
        sql`EXISTS (SELECT 1 FROM ${mailboxes} b WHERE b.id = ${mailboxId} AND b.deletes_at IS NULL)`,
      ),
    )
    .returning({ mailboxId: mailboxMembers.mailboxId });
  return rows.length > 0;
}

/** A assinatura da pessoa na caixa do endereço. */
export async function findSignature(
  database: D1Database,
  userId: UserId,
  address: string,
): Promise<WrittenBody> {
  const [row] = await drizzle(database)
    .select({ signature: mailboxMembers.signature })
    .from(addresses)
    .innerJoin(mailboxMembers, eq(mailboxMembers.mailboxId, addresses.mailboxId))
    .innerJoin(mailboxes, eq(mailboxes.id, addresses.mailboxId))
    .where(
      and(
        eq(addresses.address, address.toLowerCase()),
        eq(mailboxMembers.userId, userId),
        isNull(mailboxes.deletesAt),
      ),
    );
  return row?.signature ?? [];
}
