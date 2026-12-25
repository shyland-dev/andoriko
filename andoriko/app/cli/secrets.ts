import { generateKeyPairSync, randomBytes, randomInt } from 'node:crypto';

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

/** Assina as notificações: chave pública, ponto e chave privada, como o Worker espera. */
export function createPushKey(): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x = '', y = '', d = '' } = privateKey.export({ format: 'jwk' });
  const point = [Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')];
  return `${Buffer.concat(point).toString('base64url')}.${d}`;
}
