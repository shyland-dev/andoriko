import { describe, expect, it } from 'vitest';

import { setupRequestSchema, signInRequestSchema } from './auth';

const valid = {
  code: 'ABCDE-FGHJK-MNPQR-STUVW',
  name: 'Ana',
  email: 'ana@example.com',
  password: 'uma frase bem longa',
};

describe('setupRequestSchema', () => {
  it('normaliza código, nome e e-mail, mas não a senha', () => {
    const parsed = setupRequestSchema.parse({
      code: ' abcde fghjk-mnpqr stuvw ',
      name: ' Ana ',
      email: ' Ana@Example.COM ',
      password: ' Senha com Espaço ',
    });
    expect(parsed).toEqual({
      code: 'ABCDEFGHJKMNPQRSTUVW',
      name: 'Ana',
      email: 'ana@example.com',
      password: ' Senha com Espaço ',
    });
  });

  it.each([
    ['código curto', { code: 'ABC' }],
    ['nome em branco', { name: '  ' }],
    ['e-mail inválido', { email: 'ana@' }],
    ['senha curta', { password: 'x'.repeat(11) }],
    ['senha longa demais', { password: 'x'.repeat(129) }],
    ['campo extra', { role: 'admin' }],
  ])('recusa %s', (_case, change) => {
    expect(setupRequestSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

it('no login, a senha curta chega à conferência normal', () => {
  expect(signInRequestSchema.safeParse({ email: valid.email, password: 'x' }).success).toBe(true);
});
