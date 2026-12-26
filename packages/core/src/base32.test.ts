import { expect, it } from 'vitest';

import { encodeBase32 } from './base32';

// Vetores da RFC 4648, sem o preenchimento.
it.each([
  ['', ''],
  ['f', 'MY'],
  ['fo', 'MZXQ'],
  ['foo', 'MZXW6'],
  ['foob', 'MZXW6YQ'],
  ['fooba', 'MZXW6YTB'],
  ['foobar', 'MZXW6YTBOI'],
])('codifica "%s"', (text, expected) => {
  expect(encodeBase32(Uint8Array.from(text, (letter) => letter.charCodeAt(0)))).toBe(expected);
});
