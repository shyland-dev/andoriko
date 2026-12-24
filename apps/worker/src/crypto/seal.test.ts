import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

import { seal, unseal } from './seal';

const VALUE = new Uint8Array([1, 2, 3, 250]);
const OTHER_KEY = `${'A'.repeat(43)}=`;

it('abre só com a mesma chave, o mesmo contexto e o conteúdo intacto', async () => {
  const sealed = await seal(VALUE, env.ENCRYPTION_KEY, 'totp:ana');
  expect(await unseal(sealed, env.ENCRYPTION_KEY, 'totp:ana')).toEqual(VALUE);

  await expect(unseal(sealed, OTHER_KEY, 'totp:ana')).rejects.toThrow();
  await expect(unseal(sealed, env.ENCRYPTION_KEY, 'totp:bia')).rejects.toThrow();
  const changed = (sealed.startsWith('A') ? 'B' : 'A') + sealed.slice(1);
  await expect(unseal(changed, env.ENCRYPTION_KEY, 'totp:ana')).rejects.toThrow();
});

it('gera um resultado diferente a cada vez', async () => {
  const first = await seal(VALUE, env.ENCRYPTION_KEY, 'x');
  expect(await seal(VALUE, env.ENCRYPTION_KEY, 'x')).not.toBe(first);
});
