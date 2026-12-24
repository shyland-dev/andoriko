import { describe, expect, it } from 'vitest';

import { apiErrorSchema } from './api-error';

describe('apiErrorSchema', () => {
  it('aceita o formato padrão', () => {
    const body = { error: { code: 'not_found', message: 'Recurso não encontrado' } };
    expect(apiErrorSchema.parse(body)).toEqual(body);
  });

  it.each([
    ['código fora do padrão', { error: { code: 'Not Found', message: 'x' } }],
    ['mensagem vazia', { error: { code: 'not_found', message: '' } }],
    ['campo extra, como um stack', { error: { code: 'internal', message: 'x', stack: 'y' } }],
  ])('recusa %s', (_case, body) => {
    expect(apiErrorSchema.safeParse(body).success).toBe(false);
  });
});
