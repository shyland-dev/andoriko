import type { User, UserId } from '@andoriko/contracts';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { accessAttempts, sessions, users } from '../../db/schema';

const publicUser = { id: users.id, name: users.name, email: users.email };

export async function hasUsers(database: D1Database): Promise<boolean> {
  const rows = await drizzle(database).select({ id: users.id }).from(users).limit(1);
  return rows.length > 0;
}

export interface NewUser extends User {
  passwordHash: string;
  createdAt: number;
}

/** Cria o dono só se não houver ninguém. É um comando único: dois pedidos juntos não criam dois. */
export async function insertFirstUser(database: D1Database, user: NewUser): Promise<boolean> {
  const { id, name, email, passwordHash, createdAt } = user;
  const result = await drizzle(database).run(sql`
    INSERT INTO ${users} (id, name, email, password_hash, created_at)
    SELECT ${id}, ${name}, ${email}, ${passwordHash}, ${createdAt}
    WHERE NOT EXISTS (SELECT 1 FROM ${users})
  `);
  return result.meta.changes === 1;
}

export async function findUserByEmail(
  database: D1Database,
  email: string,
): Promise<(User & { passwordHash: string }) | undefined> {
  const [user] = await drizzle(database)
    .select({ ...publicUser, passwordHash: users.passwordHash })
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

export async function findSessionUser(
  database: D1Database,
  tokenHash: string,
  now: number,
): Promise<User | undefined> {
  const [user] = await drizzle(database)
    .select(publicUser)
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));
  return user;
}

export async function deleteSession(database: D1Database, tokenHash: string): Promise<void> {
  await drizzle(database).delete(sessions).where(eq(sessions.tokenHash, tokenHash));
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

export async function clearAttempts(database: D1Database, key: string): Promise<void> {
  await drizzle(database).delete(accessAttempts).where(eq(accessAttempts.key, key));
}
