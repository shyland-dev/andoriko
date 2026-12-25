import type { UserId } from '@andoriko/contracts';
import { and, eq, gt, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, emailLinks, sessions, users, type EmailLinkPurpose } from '../../db/schema';

export interface NewEmailLink {
  tokenHash: string;
  userId: UserId;
  purpose: EmailLinkPurpose;
  email: string;
  expiresAt: number;
}

/** Grava o link e apaga os vencidos. Um pedido de confirmação novo anula o anterior. */
export async function insertEmailLink(
  database: D1Database,
  link: NewEmailLink,
  now: number,
): Promise<void> {
  const db = drizzle(database);
  const insertion = db.insert(emailLinks).values(link);
  const expired = db.delete(emailLinks).where(lte(emailLinks.expiresAt, now));
  if (link.purpose === 'reset') {
    await db.batch([expired, insertion]);
    return;
  }
  await db.batch([
    expired,
    db
      .delete(emailLinks)
      .where(and(eq(emailLinks.userId, link.userId), eq(emailLinks.purpose, 'confirm'))),
    insertion,
  ]);
}

export async function deleteEmailLink(database: D1Database, tokenHash: string): Promise<void> {
  await drizzle(database).delete(emailLinks).where(eq(emailLinks.tokenHash, tokenHash));
}

/** Um endereço da própria instalação não serve: sem entrar, a pessoa não o lê. */
export async function isLocalAddress(database: D1Database, email: string): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ address: addresses.address })
    .from(addresses)
    .where(eq(addresses.address, email));
  return rows.length > 0;
}

/** Para onde mandar o link de quem entra com `email`. Vazio se a conta não pode usá-lo. */
export async function findRecoveryTarget(
  database: D1Database,
  email: string,
): Promise<{ userId: UserId; recoveryEmail: string } | undefined> {
  const [row] = await drizzle(database)
    .select({ userId: users.id, recoveryEmail: users.recoveryEmail })
    .from(users)
    .where(and(eq(users.email, email), isNotNull(users.recoveryEmail), isNull(users.disabledAt)));
  if (row?.recoveryEmail == null) return undefined;
  return { userId: row.userId, recoveryEmail: row.recoveryEmail };
}

const usable = (tokenHash: string, purpose: EmailLinkPurpose, now: number) =>
  and(
    eq(emailLinks.tokenHash, tokenHash),
    eq(emailLinks.purpose, purpose),
    gt(emailLinks.expiresAt, now),
  );

/** Passa a valer o endereço que recebeu o link. Os outros links da conta deixam de valer. */
export async function confirmRecoveryEmail(
  database: D1Database,
  tokenHash: string,
  now: number,
): Promise<boolean> {
  const db = drizzle(database);
  const link = usable(tokenHash, 'confirm', now);
  const owner = sql`(SELECT ${emailLinks.userId} FROM ${emailLinks} WHERE ${link})`;
  const [updated] = await db.batch([
    db
      .update(users)
      .set({ recoveryEmail: sql`(SELECT ${emailLinks.email} FROM ${emailLinks} WHERE ${link})` })
      .where(eq(users.id, owner)),
    db.delete(emailLinks).where(eq(emailLinks.userId, owner)),
  ]);
  return updated.meta.changes > 0;
}

export async function removeRecoveryEmail(database: D1Database, userId: UserId): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.update(users).set({ recoveryEmail: null }).where(eq(users.id, userId)),
    db.delete(emailLinks).where(eq(emailLinks.userId, userId)),
  ]);
}

/**
 * Troca a senha, encerra as sessões e gasta todos os links da conta. O segundo fator e as passkeys
 * ficam. Devolve o e-mail de entrada, ou vazio se o link não vale mais.
 */
export async function resetPassword(
  database: D1Database,
  tokenHash: string,
  passwordHash: string,
  now: number,
): Promise<string | undefined> {
  const db = drizzle(database);
  const owner = sql`(SELECT ${emailLinks.userId} FROM ${emailLinks}
    WHERE ${usable(tokenHash, 'reset', now)})`;
  const [updated] = await db.batch([
    db
      .update(users)
      .set({ passwordHash })
      .where(and(eq(users.id, owner), isNull(users.disabledAt)))
      .returning({ email: users.email }),
    db.delete(sessions).where(eq(sessions.userId, owner)),
    db.delete(emailLinks).where(eq(emailLinks.userId, owner)),
  ]);
  return updated[0]?.email;
}

export async function hasUsableReset(
  database: D1Database,
  tokenHash: string,
  now: number,
): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ userId: emailLinks.userId })
    .from(emailLinks)
    .where(usable(tokenHash, 'reset', now));
  return rows.length > 0;
}
