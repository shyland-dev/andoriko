import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from './password';

describe('senha', () => {
  it('confere a certa, recusa a errada e usa um sal por hash', async () => {
    const [first, second] = await Promise.all([hashPassword('açaí 123'), hashPassword('açaí 123')]);
    expect(first).not.toBe(second);
    expect(await verifyPassword('açaí 123', first)).toBe(true);
    expect(await verifyPassword('acai 123', first)).toBe(false);
  });

  it('aceita a mesma senha digitada com acento composto', async () => {
    const hash = await hashPassword('caf\u00e9');
    expect(await verifyPassword('cafe\u0301', hash)).toBe(true);
  });

  it('confere com os parâmetros gravados, não com os atuais', async () => {
    // Segundo vetor da RFC 7914 (N=1024, r=8, p=16), com a chave cortada em 32 bytes.
    const stored = 'scrypt$10$8$16$TmFDbA$_bq-HJ00cgB4VucZDQHp_nxq18vII3gw53N2Y0s3MWI';
    expect(await verifyPassword('password', stored)).toBe(true);
  });

  it('falha com hash corrompido em vez de aceitar', async () => {
    await expect(verifyPassword('x', 'scrypt$15$8$3$')).rejects.toThrow('formato inválido');
  });
});
