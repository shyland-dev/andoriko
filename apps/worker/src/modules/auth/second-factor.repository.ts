import type { UserId } from '@andoriko/contracts';
import { and, count, eq, gt, isNotNull, isNull, lt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { emailLinks, recoveryCodes, totpSecrets, users } from '../../db/schema';

export interface SecurityRow {
  totpEnabled: boolean;
  recoveryCodesLeft: number;
  hasRecoveryKey: boolean;
  recoveryEmail: string | null;
  pendingRecoveryEmail: string | null;
}

export async function readSecurity(database: D1Database, userId: UserId): Promise<SecurityRow> {
  const db = drizzle(database);
  const [totp, codes, accounts, pending] = await db.batch([
    db
      .select({ userId: totpSecrets.userId })
      .from(totpSecrets)
      .where(and(eq(totpSecrets.userId, userId), isNotNull(totpSecrets.confirmedAt))),
    db.select({ total: count() }).from(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
    db
      .select({ recoveryKeyHash: users.recoveryKeyHash, recoveryEmail: users.recoveryEmail })
      .from(users)
      .where(eq(users.id, userId)),
    db
      .select({ email: emailLinks.email })
      .from(emailLinks)
      .where(
        and(
          eq(emailLinks.userId, userId),
          eq(emailLinks.purpose, 'confirm'),
          gt(emailLinks.expiresAt, Date.now()),
        ),
      ),
  ]);
  return {
    totpEnabled: totp.length > 0,
    recoveryCodesLeft: codes[0]?.total ?? 0,
    hasRecoveryKey: accounts[0]?.recoveryKeyHash != null,
    recoveryEmail: accounts[0]?.recoveryEmail ?? null,
    pendingRecoveryEmail: pending[0]?.email ?? null,
  };
}

/** Guarda um segredo ainda não confirmado. Não troca um que já está em uso. */
export async function savePendingTotp(
  database: D1Database,
  userId: UserId,
  sealedSecret: string,
): Promise<boolean> {
  const result = await drizzle(database)
    .insert(totpSecrets)
    .values({ userId, sealedSecret })
    .onConflictDoUpdate({
      target: totpSecrets.userId,
      set: { sealedSecret },
      setWhere: isNull(totpSecrets.confirmedAt),
    });
  return result.meta.changes === 1;
}

export async function findSealedTotp(
  database: D1Database,
  userId: UserId,
  status: 'pending' | 'enabled',
): Promise<string | undefined> {
  const confirmed = totpSecrets.confirmedAt;
  const [row] = await drizzle(database)
    .select({ sealedSecret: totpSecrets.sealedSecret })
    .from(totpSecrets)
    .where(
      and(
        eq(totpSecrets.userId, userId),
        status === 'enabled' ? isNotNull(confirmed) : isNull(confirmed),
      ),
    );
  return row?.sealedSecret;
}

export async function enableTotp(
  database: D1Database,
  userId: UserId,
  confirmation: { step: number; now: number; codeHashes: string[] },
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db
      .update(totpSecrets)
      .set({ confirmedAt: confirmation.now, lastUsedStep: confirmation.step })
      .where(eq(totpSecrets.userId, userId)),
    db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
    db
      .insert(recoveryCodes)
      .values(confirmation.codeHashes.map((codeHash) => ({ codeHash, userId }))),
  ]);
}

/** Marca o intervalo como usado. Devolve `false` se ele, ou um posterior, já foi. */
export async function useTotpStep(
  database: D1Database,
  userId: UserId,
  step: number,
): Promise<boolean> {
  const result = await drizzle(database)
    .update(totpSecrets)
    .set({ lastUsedStep: step })
    .where(and(eq(totpSecrets.userId, userId), lt(totpSecrets.lastUsedStep, step)));
  return result.meta.changes === 1;
}

/** Apaga o código. Devolve `false` se ele não existe ou já foi usado. */
export async function useRecoveryCode(
  database: D1Database,
  userId: UserId,
  codeHash: string,
): Promise<boolean> {
  const result = await drizzle(database)
    .delete(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), eq(recoveryCodes.codeHash, codeHash)));
  return result.meta.changes === 1;
}

export async function replaceRecoveryCodes(
  database: D1Database,
  userId: UserId,
  codeHashes: string[],
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
    db.insert(recoveryCodes).values(codeHashes.map((codeHash) => ({ codeHash, userId }))),
  ]);
}

export async function removeTotp(database: D1Database, userId: UserId): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.delete(totpSecrets).where(eq(totpSecrets.userId, userId)),
    db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
  ]);
}

export async function saveRecoveryKeyHash(
  database: D1Database,
  userId: UserId,
  recoveryKeyHash: string,
): Promise<void> {
  await drizzle(database).update(users).set({ recoveryKeyHash }).where(eq(users.id, userId));
}
