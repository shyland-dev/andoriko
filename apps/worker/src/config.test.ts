import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { loadConfig } from './config';

describe('loadConfig', () => {
  it.each([
    ['https://mail.example.com/', 'https://mail.example.com'],
    ['http://localhost:8787', 'http://localhost:8787'],
  ])('aceita %s', (value, expected) => {
    expect(loadConfig({ ...env, APP_URL: value }).appUrl).toBe(expected);
  });

  it.each(['', 'mail.example.com', 'http://mail.example.com', 'javascript:alert(1)'])(
    'recusa "%s"',
    (value) => {
      expect(() => loadConfig({ ...env, APP_URL: value })).toThrow(
        'Configuração inválida: APP_URL',
      );
    },
  );

  it('recusa a falta da variável', () => {
    expect(() =>
      loadConfig({
        DB: env.DB,
        RAW: env.RAW,
        BACKUP: env.BACKUP,
        BACKUPS: env.BACKUPS,
        INBOUND: env.INBOUND,
        OUTBOUND: env.OUTBOUND,
        EMAIL: env.EMAIL,
        LIVE: env.LIVE,
        ENCRYPTION_KEY: env.ENCRYPTION_KEY,
        PUSH_KEY: env.PUSH_KEY,
      }),
    ).toThrow('APP_URL');
  });

  it('não mostra o valor recusado', () => {
    expect(() => loadConfig({ ...env, APP_URL: 'valor-secreto' })).not.toThrow('valor-secreto');
  });
});
