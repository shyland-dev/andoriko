import type { User, UserId } from '@andoriko/contracts';
import { and, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import {
  accessAttempts,
  emailLinks,
  passkeys,
  recoveryCodes,
  sessions,
  totpSecrets,
  users,
} from '../../db/schema';

/** Também é `true` enquanto a exclusão corre. */
export const isDisabled = sql<boolean>`${users.disabledAt} IS NOT NULL`.mapWith(Boolean);

/** O que a API mostra de uma pessoa. */
export const publicUser = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  picture: users.picture,
};

export async function hasUsers(database: D1Database): Promise<boolean> {
  const rows = await drizzle(database).select({ id: users.id }).from(users).limit(1);
  return rows.length > 0;
}

export interface NewUser extends User {
  passwordHash: string;
  recoveryKeyHash: string;
  createdAt: number;
}

/** Cria o dono só se não houver ninguém. É um comando único: dois pedidos juntos não criam dois. */
export async function insertFirstUser(database: D1Database, user: NewUser): Promise<boolean> {
  const { id, name, email, role, passwordHash, recoveryKeyHash, createdAt } = user;
  const result = await drizzle(database).run(sql`
    INSERT INTO ${users} (id, name, email, role, password_hash, recovery_key_hash, created_at)
    SELECT ${id}, ${name}, ${email}, ${role}, ${passwordHash}, ${recoveryKeyHash}, ${createdAt}
    WHERE NOT EXISTS (SELECT 1 FROM ${users})
  `);
  return result.meta.changes === 1;
}

export interface StoredUser {
  user: User;
  isDisabled: boolean;
  passwordHash: string;
  recoveryKeyHash: string | null;
}

export async function findUserByEmail(
  database: D1Database,
  email: string,
): Promise<StoredUser | undefined> {
  const [user] = await drizzle(database)
    .select({
      user: publicUser,
      isDisabled,
      passwordHash: users.passwordHash,
      recoveryKeyHash: users.recoveryKeyHash,
    })
    .from(users)
    .where(eq(users.email, email));
  return user;
}

export interface NewSession {
  id: string;
  userId: UserId;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
  verifiedAt: number;
  lastSeenAt: number;
  browser: string | null;
  system: string | null;
}

/** Grava a sessão e aproveita para apagar as vencidas da mesma conta. */
export async function insertSession(database: D1Database, session: NewSession): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db
      .delete(sessions)
      .where(and(eq(sessions.userId, session.userId), lte(sessions.expiresAt, session.createdAt))),
    db.insert(sessions).values(session),
  ]);
}

export interface StoredSession {
  id: string;
  verifiedAt: number;
  lastSeenAt: number;
  user: User;
}

export async function findSession(
  database: D1Database,
  tokenHash: string,
  now: number,
): Promise<StoredSession | undefined> {
  const [session] = await drizzle(database)
    .select({
      id: sessions.id,
      verifiedAt: sessions.verifiedAt,
      lastSeenAt: sessions.lastSeenAt,
      user: publicUser,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now), isNull(users.disabledAt)),
    );
  return session;
}

export async function touchSession(database: D1Database, id: string, now: number): Promise<void> {
  await drizzle(database).update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, id));
}

export async function deleteSession(database: D1Database, tokenHash: string): Promise<void> {
  await drizzle(database).delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

/**
 * Troca a senha e a chave usada, e remove o segundo fator, as passkeys e todas as sessões.
 * Devolve `false` se a chave já foi trocada por outro pedido.
 */
export async function resetAccess(
  database: D1Database,
  userId: UserId,
  usedKeyHash: string,
  next: { passwordHash: string; recoveryKeyHash: string },
): Promise<boolean> {
  const db = drizzle(database);
  const [updated] = await db.batch([
    db
      .update(users)
      .set(next)
      .where(and(eq(users.id, userId), eq(users.recoveryKeyHash, usedKeyHash))),
    db.delete(totpSecrets).where(eq(totpSecrets.userId, userId)),
    db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
    db.delete(passkeys).where(eq(passkeys.userId, userId)),
    db.delete(sessions).where(eq(sessions.userId, userId)),
    db.delete(emailLinks).where(eq(emailLinks.userId, userId)),
  ]);
  return updated.meta.changes === 1;
}

export interface Attempts {
  count: number;
  resetsAt: number;
}

/** Soma uma tentativa. O prazo conta da primeira e não se estende com as seguintes. */
export async function countAttempt(
  database: D1Database,
  key: string,
  now: number,
  resetsAt: number,
): Promise<Attempts> {
  const db = drizzle(database);
  const [, rows] = await db.batch([
    db.delete(accessAttempts).where(lte(accessAttempts.resetsAt, now)),
    db
      .insert(accessAttempts)
      .values({ key, count: 1, resetsAt })
      .onConflictDoUpdate({
        target: accessAttempts.key,
        set: { count: sql`${accessAttempts.count} + 1` },
      })
      .returning({ count: accessAttempts.count, resetsAt: accessAttempts.resetsAt }),
  ]);
  const [attempts] = rows;
  if (attempts === undefined) throw new Error('A tentativa não foi gravada');
  return attempts;
}

export async function clearAttempts(database: D1Database, keys: string[]): Promise<void> {
  await drizzle(database).delete(accessAttempts).where(inArray(accessAttempts.key, keys));
}
