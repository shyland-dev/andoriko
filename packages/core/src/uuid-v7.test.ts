import { describe, expect, it } from 'vitest';

import { createUuidV7 } from './uuid-v7';

const RANDOM = Uint8Array.of(0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f);

describe('createUuidV7', () => {
  it('reproduz o exemplo da RFC 9562', () => {
    expect(createUuidV7(0x017f22e279b0, RANDOM)).toBe('017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
  });

  it('mantém versão e variante com qualquer byte aleatório', () => {
    const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(createUuidV7(0, new Uint8Array(10).fill(0x00))).toMatch(pattern);
    expect(createUuidV7(0, new Uint8Array(10).fill(0xff))).toMatch(pattern);
  });

  it('ordena por tempo como texto', () => {
    const earlier = createUuidV7(1_000, new Uint8Array(10).fill(0xff));
    const later = createUuidV7(1_001, new Uint8Array(10));
    expect(earlier < later).toBe(true);
  });

  it.each([-1, 1.5, Number.NaN, 2 ** 48])('recusa o timestamp %s', (timestamp) => {
    expect(() => createUuidV7(timestamp, RANDOM)).toThrow(RangeError);
  });

  it('recusa quantidade errada de bytes aleatórios', () => {
    expect(() => createUuidV7(0, new Uint8Array(9))).toThrow(RangeError);
  });
});
