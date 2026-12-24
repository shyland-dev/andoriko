import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/** Parâmetros medidos em docs/provas.md. Ficam gravados no hash para poderem aumentar depois. */
const LOG_N = 15;
const BLOCK_SIZE = 8;
const PARALLELISM = 3;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

const HASH_FORMAT = /^scrypt\$(\d{1,2})\$(\d{1,2})\$(\d{1,2})\$([\w-]+)\$([\w-]+)$/;

function fromBase64Url(value: string): Uint8Array {
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function derive(
  password: string,
  salt: Uint8Array,
  logN: number,
  blockSize: number,
  parallelism: number,
): Promise<Buffer> {
  const N = 2 ** logN;
  const options: ScryptOptions = {
    N,
    r: blockSize,
    p: parallelism,
    // O padrão do Node, 32 MB, fica logo abaixo do que estes parâmetros usam.
    maxmem: 256 * N * blockSize,
  };
  return new Promise((resolve, reject) => {
    // NFKC: a mesma senha digitada em teclados diferentes gera os mesmos bytes.
    scrypt(password.normalize('NFKC'), salt, KEY_BYTES, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, LOG_N, BLOCK_SIZE, PARALLELISM);
  const parameters = [LOG_N, BLOCK_SIZE, PARALLELISM].join('$');
  return `scrypt$${parameters}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, logN, blockSize, parallelism, salt, key] = HASH_FORMAT.exec(stored) ?? [];
  if (salt === undefined || key === undefined) throw new Error('Hash de senha em formato inválido');
  const expected = fromBase64Url(key);
  const actual = await derive(
    password,
    fromBase64Url(salt),
    Number(logN),
    Number(blockSize),
    Number(parallelism),
  );
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Gasta o mesmo tempo de uma conferência real, para não revelar se o e-mail existe. */
export async function verifyAgainstNobody(password: string): Promise<false> {
  await derive(password, new Uint8Array(SALT_BYTES), LOG_N, BLOCK_SIZE, PARALLELISM);
  return false;
}
