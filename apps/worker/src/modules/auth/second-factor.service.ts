import { randomBytes } from 'node:crypto';

import type { SecurityState, TotpEnrollment, User, UserId } from '@andoriko/contracts';
import { encodeBase32 } from '@andoriko/core';

import { seal, unseal } from '../../crypto/seal';
import {
  enableTotp,
  findSealedTotp,
  readSecurity,
  removeTotp,
  replaceRecoveryCodes,
  savePendingTotp,
  saveRecoveryKeyHash,
  useRecoveryCode,
  useTotpStep,
} from './second-factor.repository';
import { createRecoveryCodes, createRecoveryKey, hashSecret } from './secrets';
import { matchTotp, totpUri } from './totp';

const TOTP_SECRET_BYTES = 20;

export interface SecretStore {
  database: D1Database;
  encryptionKey: string;
}

const sealContext = (userId: UserId) => `totp:${userId}`;

export function getSecurity(database: D1Database, userId: UserId): Promise<SecurityState> {
  return readSecurity(database, userId);
}

/** Devolve `undefined` se a verificação já está ativa: é preciso desativar antes de trocar. */
export async function beginTotp(
  { database, encryptionKey }: SecretStore,
  user: User,
): Promise<TotpEnrollment | undefined> {
  const secret = new Uint8Array(randomBytes(TOTP_SECRET_BYTES));
  const sealed = await seal(secret, encryptionKey, sealContext(user.id));
  if (!(await savePendingTotp(database, user.id, sealed))) return undefined;
  const text = encodeBase32(secret);
  return { secret: text, uri: totpUri(text, user.email) };
}

/** Ativa com o primeiro código certo e devolve os códigos de recuperação. */
export async function confirmTotp(
  { database, encryptionKey }: SecretStore,
  userId: UserId,
  code: string,
): Promise<string[] | undefined> {
  const sealed = await findSealedTotp(database, userId, 'pending');
  if (sealed === undefined) return undefined;
  const now = Date.now();
  const step = matchTotp(await unseal(sealed, encryptionKey, sealContext(userId)), code, now);
  if (step === undefined) return undefined;

  const codes = createRecoveryCodes();
  await enableTotp(database, userId, { step, now, codeHashes: codes.map(hashSecret) });
  return codes;
}

export async function disableTotp(database: D1Database, userId: UserId): Promise<void> {
  await removeTotp(database, userId);
}

export type SecondFactorCheck = 'not_enabled' | 'missing' | 'valid' | 'invalid';

/** Aceita o código do aplicativo ou um de recuperação. Os dois valem uma vez só. */
export async function checkSecondFactor(
  { database, encryptionKey }: SecretStore,
  userId: UserId,
  value: string | undefined,
): Promise<SecondFactorCheck> {
  const sealed = await findSealedTotp(database, userId, 'enabled');
  if (sealed === undefined) return 'not_enabled';
  if (value === undefined) return 'missing';

  if (value.length !== 6) {
    return (await useRecoveryCode(database, userId, hashSecret(value))) ? 'valid' : 'invalid';
  }
  const secret = await unseal(sealed, encryptionKey, sealContext(userId));
  const step = matchTotp(secret, value, Date.now());
  if (step === undefined) return 'invalid';
  return (await useTotpStep(database, userId, step)) ? 'valid' : 'invalid';
}

export async function renewRecoveryCodes(
  database: D1Database,
  userId: UserId,
): Promise<string[] | undefined> {
  const { totpEnabled } = await readSecurity(database, userId);
  if (!totpEnabled) return undefined;
  const codes = createRecoveryCodes();
  await replaceRecoveryCodes(database, userId, codes.map(hashSecret));
  return codes;
}

export async function renewRecoveryKey(database: D1Database, userId: UserId): Promise<string> {
  const key = createRecoveryKey();
  await saveRecoveryKeyHash(database, userId, hashSecret(key));
  return key;
}
