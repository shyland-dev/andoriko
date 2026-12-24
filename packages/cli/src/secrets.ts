import { randomBytes, randomInt } from 'node:crypto';

/** Sem I, O, 0 e 1, que se confundem quando o código é copiado à mão. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUPS = 6;
const GROUP_LENGTH = 4;

/** 24 caracteres (120 bits) em grupos. A API ignora os hífens. */
export function createSetupCode(): string {
  const group = () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join(
      '',
    );
  return Array.from({ length: GROUPS }, group).join('-');
}

export function createEncryptionKey(): string {
  return randomBytes(32).toString('base64');
}
