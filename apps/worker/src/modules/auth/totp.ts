import { createHmac, timingSafeEqual } from 'node:crypto';

const STEP_MS = 30_000;
/** Um intervalo para cada lado, para relógios um pouco fora da hora. */
const TOLERANCE = 1;

/** Código de 6 dígitos da RFC 6238, com SHA-1, o único que todos os aplicativos aceitam. */
export function totpCode(secret: Uint8Array, step: number): string {
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const digest = createHmac('sha1', secret).update(new Uint8Array(counter.buffer)).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return (value % 1_000_000).toString().padStart(6, '0');
}

/** Devolve o intervalo em que o código vale. Quem chama grava o intervalo para não aceitá-lo de novo. */
export function matchTotp(secret: Uint8Array, code: string, now: number): number | undefined {
  const current = Math.floor(now / STEP_MS);
  const encoder = new TextEncoder();
  for (let step = current - TOLERANCE; step <= current + TOLERANCE; step += 1) {
    const expected = encoder.encode(totpCode(secret, step));
    const actual = encoder.encode(code);
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return step;
  }
  return undefined;
}

/** Endereço lido pelos aplicativos autenticadores. */
export function totpUri(secret: string, email: string): string {
  const query = new URLSearchParams({ secret, issuer: 'Andoriko' });
  return `otpauth://totp/Andoriko:${encodeURIComponent(email)}?${query.toString()}`;
}
