import type { Passkey, User, UserId } from '@andoriko/contracts';
import { and, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { passkeyChallenges, passkeys, users } from '../../db/schema';
import { isDisabled, publicUser } from './auth.repository';

export interface Challenge {
  challenge: string;
  /** Vazio no desafio de entrada, quando ainda não se sabe quem é. */
  userId: UserId | null;
  expiresAt: number;
}

export async function insertChallenge(
  database: D1Database,
  challenge: Challenge,
  now: number,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.delete(passkeyChallenges).where(lte(passkeyChallenges.expiresAt, now)),
    db.insert(passkeyChallenges).values(challenge),
  ]);
}

/** Apaga o desafio ao usar: a mesma resposta não vale de novo, nem para outra pessoa. */
export async function takeChallenge(
  database: D1Database,
  challenge: string,
  userId: UserId | null,
  now: number,
): Promise<boolean> {
  const owner = passkeyChallenges.userId;
  const result = await drizzle(database)
    .delete(passkeyChallenges)
    .where(
      and(
        eq(passkeyChallenges.challenge, challenge),
        userId === null ? isNull(owner) : eq(owner, userId),
        gt(passkeyChallenges.expiresAt, now),
      ),
    );
  return result.meta.changes === 1;
}

export async function listPasskeys(database: D1Database, userId: UserId): Promise<Passkey[]> {
  return drizzle(database)
    .select({
      id: passkeys.id,
      name: passkeys.name,
      createdAt: passkeys.createdAt,
      lastUsedAt: passkeys.lastUsedAt,
    })
    .from(passkeys)
    .where(eq(passkeys.userId, userId))
    .orderBy(desc(passkeys.createdAt));
}

export type NewPasskey = Omit<typeof passkeys.$inferInsert, 'lastUsedAt'>;

/** Devolve `false` se essa passkey já está cadastrada. */
export async function insertPasskey(database: D1Database, passkey: NewPasskey): Promise<boolean> {
  const result = await drizzle(database).insert(passkeys).values(passkey).onConflictDoNothing();
  return result.meta.changes === 1;
}

export interface StoredPasskey {
  isDisabled: boolean;
  publicKey: string;
  counter: number;
  user: User;
}

export async function findPasskey(
  database: D1Database,
  id: string,
): Promise<StoredPasskey | undefined> {
  const [passkey] = await drizzle(database)
    .select({
      publicKey: passkeys.publicKey,
      counter: passkeys.counter,
      user: publicUser,
      isDisabled,
    })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(eq(passkeys.id, id));
  return passkey;
}

export async function markPasskeyUsed(
  database: D1Database,
  id: string,
  counter: number,
  now: number,
): Promise<void> {
  await drizzle(database)
    .update(passkeys)
    .set({ counter, lastUsedAt: now })
    .where(eq(passkeys.id, id));
}

/** Só apaga passkey da própria conta. */
export async function deletePasskey(
  database: D1Database,
  userId: UserId,
  id: string,
): Promise<boolean> {
  const result = await drizzle(database)
    .delete(passkeys)
    .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)));
  return result.meta.changes === 1;
}
