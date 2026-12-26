import { createHash, randomBytes } from 'node:crypto';

import { encodeBase32 } from '@andoriko/core';

const RECOVERY_CODE_BYTES = 10;
const RECOVERY_KEY_BYTES = 20;
const RECOVERY_CODE_COUNT = 10;

/** Basta SHA-256 porque só recebe valores aleatórios longos. Senha usa scrypt, em password.ts. */
export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function createRecoveryKey(): string {
  return encodeBase32(randomBytes(RECOVERY_KEY_BYTES));
}

export function createRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () =>
    encodeBase32(randomBytes(RECOVERY_CODE_BYTES)),
  );
}
