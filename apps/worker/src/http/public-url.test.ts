import { describe, expect, it } from 'vitest';

import { parsePublicUrl } from './public-url';

describe('parsePublicUrl', () => {
  it.each([
    ['https://img.example.com/a.png?x=1', 'https://img.example.com/a.png?x=1'],
    ['http://img.example.com/a.png', 'https://img.example.com/a.png'],
  ])('aceita %s', (value, expected) => {
    expect(parsePublicUrl(value)?.href).toBe(expected);
  });

  it.each([
    '',
    '/a.png',
    'data:image/png;base64,AA',
    'file:///etc/passwd',
    'https://localhost/a.png',
    'https://localhost./a.png',
    'https://servidor/a.png',
    'https://nas.local/a.png',
    'https://10.0.0.1/a.png',
    'https://0x7f.1/a.png',
    'https://2130706433/a.png',
    'https://[::1]/a.png',
    'https://img.example.com:8443/a.png',
    'https://ana:senha@img.example.com/a.png',
  ])('recusa %s', (value) => {
    expect(parsePublicUrl(value)).toBeUndefined();
  });

  it('resolve um redirecionamento relativo', () => {
    expect(parsePublicUrl('/b.png', new URL('https://img.example.com/a.png'))?.href).toBe(
      'https://img.example.com/b.png',
    );
  });
});
