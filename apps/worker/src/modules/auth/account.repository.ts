import type { ActiveSession, Profile, UserId } from '@andoriko/contracts';
import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { emailLinks, sessions, users } from '../../db/schema';

/** Devolve `false` se o e-mail já é de outra conta. */
export async function updateProfile(
  database: D1Database,
  userId: UserId,
  { name, email }: Profile,
): Promise<boolean> {
  const result = await drizzle(database).run(sql`
    UPDATE ${users} SET name = ${name}, email = ${email}
    WHERE id = ${userId}
      AND NOT EXISTS (SELECT 1 FROM ${users} WHERE email = ${email} AND id <> ${userId})
  `);
  return result.meta.changes === 1;
}

const othersOf = (userId: UserId, currentId: string) =>
  and(eq(sessions.userId, userId), ne(sessions.id, currentId));

/** Troca a senha, anula os links por e-mail e encerra as outras sessões, para quem sabia a anterior perder o acesso. */
export async function updatePassword(
  database: D1Database,
  userId: UserId,
  currentId: string,
  passwordHash: string,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.update(users).set({ passwordHash }).where(eq(users.id, userId)),
    db.delete(sessions).where(othersOf(userId, currentId)),
    db.delete(emailLinks).where(eq(emailLinks.userId, userId)),
  ]);
}

/** A sessão atual vem primeiro, e depois as usadas há menos tempo. */
export async function listSessions(
  database: D1Database,
  userId: UserId,
  currentId: string,
  now: number,
): Promise<ActiveSession[]> {
  const rows = await drizzle(database)
    .select({
      id: sessions.id,
      browser: sessions.browser,
      system: sessions.system,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)))
    .orderBy(desc(eq(sessions.id, currentId)), desc(sessions.lastSeenAt));
  return rows.map((session) => ({ ...session, current: session.id === currentId }));
}

/** Só encerra sessão da própria conta. */
export async function endSession(
  database: D1Database,
  userId: UserId,
  id: string,
): Promise<boolean> {
  const result = await drizzle(database)
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId)));
  return result.meta.changes === 1;
}

export async function endOtherSessions(
  database: D1Database,
  userId: UserId,
  currentId: string,
): Promise<void> {
  await drizzle(database).delete(sessions).where(othersOf(userId, currentId));
}

export async function markSessionVerified(
  database: D1Database,
  id: string,
  now: number,
): Promise<void> {
  await drizzle(database).update(sessions).set({ verifiedAt: now }).where(eq(sessions.id, id));
}
