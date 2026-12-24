import { describe, expect, it } from 'vitest';

import { matchTotp, totpCode } from './totp';

const SECRET = new TextEncoder().encode('12345678901234567890');

describe('TOTP', () => {
  // Vetores da RFC 6238 para SHA-1, com os 6 últimos dígitos.
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_111_111_111, '050471'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
    [20_000_000_000, '353130'],
  ])('no segundo %i, gera %s', (seconds, code) => {
    expect(totpCode(SECRET, Math.floor(seconds / 30))).toBe(code);
  });

  it('aceita um intervalo de diferença e recusa dois', () => {
    const now = 1_111_111_109_000;
    const step = Math.floor(now / 30_000);
    expect(matchTotp(SECRET, '081804', now)).toBe(step);
    expect(matchTotp(SECRET, '081804', now + 30_000)).toBe(step);
    expect(matchTotp(SECRET, '081804', now - 30_000)).toBe(step);
    expect(matchTotp(SECRET, '081804', now + 60_000)).toBeUndefined();
    expect(matchTotp(SECRET, '08180', now)).toBeUndefined();
  });
});
