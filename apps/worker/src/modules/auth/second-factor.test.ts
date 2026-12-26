import {
  accountOpenedSchema,
  recoveryCodesSchema,
  securityStateSchema,
  totpEnrollmentSchema,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  OWNER,
  resetDatabase,
  sessionStatus,
  setAttempts,
  SETUP,
} from '../../../test/api';
import { ATTEMPT_POLICIES } from './auth.service';
import { CONFIRMATION_LIFETIME } from './require-user';
import { totpCode } from './totp';

const STEP = 30_000;
const NEW_PASSWORD = 'outra frase bem longa';

let cookie: string;
let recoveryKey: string;

function decodeBase32(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(text, (c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], (byte) => Number.parseInt(byte, 2));
}

/** Código do intervalo atual, ou de um vizinho, que também é aceito. */
const codeAt = (secret: string, offset = 0) =>
  totpCode(decodeBase32(secret), Math.floor(Date.now() / STEP) + offset);

const enter = (secondFactor?: string, password = OWNER.password) =>
  call('POST', '/api/session', { body: { email: OWNER.email, password, secondFactor } });

const recover = (key: string, password = NEW_PASSWORD) =>
  call('POST', '/api/recovery', { body: { email: OWNER.email, recoveryKey: key, password } });

async function security() {
  return securityStateSchema.parse(
    await (await call('GET', '/api/account/security', { cookie })).json(),
  );
}

/** Ativa usando o código do intervalo anterior, para o atual continuar disponível no teste. */
async function enable(): Promise<{ secret: string; used: string; codes: string[] }> {
  const { secret } = totpEnrollmentSchema.parse(
    await (await call('POST', '/api/account/totp', { cookie })).json(),
  );
  const used = codeAt(secret, -1);
  const response = await call('POST', '/api/account/totp/confirm', {
    cookie,
    body: { code: used },
  });
  return { secret, used, codes: recoveryCodesSchema.parse(await response.json()).recoveryCodes };
}

beforeEach(async () => {
  await resetDatabase();
  const response = await call('POST', '/api/setup', { body: SETUP });
  cookie = cookieOf(response);
  ({ recoveryKey } = accountOpenedSchema.parse(await response.json()));
});

describe('verificação em duas etapas', () => {
  it('só vale depois de confirmar um código', async () => {
    const response = await call('POST', '/api/account/totp', { cookie });
    const { secret, uri } = totpEnrollmentSchema.parse(await response.json());
    expect(uri).toContain(`secret=${secret}`);
    expect((await security()).totpEnabled).toBe(false);
    expect((await enter()).status).toBe(200);

    const wrong = await call('POST', '/api/account/totp/confirm', {
      cookie,
      body: { code: codeAt(secret, 50) },
    });
    expect(await errorCode(wrong)).toBe('invalid_second_factor');
    expect((await security()).totpEnabled).toBe(false);
  });

  it('pede o código depois da senha certa e não aceita o mesmo código duas vezes', async () => {
    const { secret, used } = await enable();
    expect(await security()).toEqual({
      totpEnabled: true,
      recoveryCodesLeft: 10,
      hasRecoveryKey: true,
      recoveryEmail: null,
      pendingRecoveryEmail: null,
    });

    expect(await errorCode(await enter())).toBe('second_factor_required');
    expect(await errorCode(await enter(undefined, 'senha errada'))).toBe('invalid_credentials');
    expect(await errorCode(await enter(used))).toBe('invalid_second_factor');

    const code = codeAt(secret);
    const responses = await Promise.all([enter(code), enter(code)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
  });

  it('aceita cada código de recuperação uma vez, mesmo com pedidos simultâneos', async () => {
    const { codes } = await enable();
    const [code = ''] = codes;
    const typed = `${code.slice(0, 8)}-${code.slice(8)}`.toLowerCase();
    const responses = await Promise.all([enter(typed), enter(typed)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
    expect((await security()).recoveryCodesLeft).toBe(9);
  });

  it('limita as tentativas do segundo fator por um dia', async () => {
    const { secret } = await enable();
    const user = await env.DB.prepare('SELECT id FROM users').first<string>('id');
    await setAttempts(
      `second-factor:${user ?? ''}`,
      ATTEMPT_POLICIES['second-factor'].limit,
      Date.now() + ATTEMPT_POLICIES['second-factor'].window,
    );
    const response = await enter(codeAt(secret));
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(23 * 3600);
  });

  it('não troca um segredo em uso e volta à senha simples ao desativar', async () => {
    await enable();
    const again = await call('POST', '/api/account/totp', { cookie });
    expect(await errorCode(again)).toBe('totp_already_enabled');

    expect((await call('DELETE', '/api/account/totp', { cookie })).status).toBe(204);
    expect(await security()).toMatchObject({ totpEnabled: false, recoveryCodesLeft: 0 });
    expect((await enter()).status).toBe(200);
  });

  it('renovar os códigos invalida os anteriores', async () => {
    const { codes } = await enable();
    const response = await call('POST', '/api/account/recovery-codes', { cookie });
    const renewed = recoveryCodesSchema.parse(await response.json()).recoveryCodes;
    expect((await enter(codes[0])).status).toBe(401);
    expect((await enter(renewed[0])).status).toBe(200);
  });

  it('não guarda o segredo nem os códigos em texto', async () => {
    const { secret, codes } = await enable();
    const stored = JSON.stringify([
      await env.DB.prepare('SELECT * FROM totp_secrets').all(),
      await env.DB.prepare('SELECT * FROM recovery_codes').all(),
      await env.DB.prepare('SELECT * FROM users').all(),
    ]);
    for (const value of [secret, recoveryKey, ...codes]) expect(stored).not.toContain(value);
  });
});

describe('chave de recuperação', () => {
  it('troca a senha, remove o segundo fator, encerra as sessões e vale uma vez', async () => {
    await enable();
    const response = await recover(recoveryKey.toLowerCase());
    expect(response.status).toBe(200);
    const opened = accountOpenedSchema.parse(await response.json());
    expect(opened.recoveryKey).not.toBe(recoveryKey);
    expect(await sessionStatus(cookieOf(response))).toBe('signed_in');

    expect(await sessionStatus(cookie)).toBe('signed_out');
    expect((await enter()).status).toBe(401);
    expect((await enter(undefined, NEW_PASSWORD)).status).toBe(200);
    expect(await errorCode(await recover(recoveryKey))).toBe('invalid_recovery_key');
    expect((await recover(opened.recoveryKey)).status).toBe(200);
  });

  it('responde igual para chave errada e e-mail desconhecido, e limita as tentativas', async () => {
    const wrong = await recover('A'.repeat(32));
    const unknown = await call('POST', '/api/recovery', {
      body: { email: 'ninguem@example.com', recoveryKey, password: NEW_PASSWORD },
    });
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toBe(await unknown.text());

    await env.DB.prepare('DELETE FROM access_attempts').run();
    await setAttempts(`recovery:${OWNER.email}`, ATTEMPT_POLICIES.recovery.limit);
    expect((await recover(recoveryKey)).status).toBe(429);
  });

  it('pode ser trocada, e a anterior deixa de valer', async () => {
    await call('POST', '/api/account/recovery-key', { cookie });
    expect((await recover(recoveryKey)).status).toBe(401);
  });
});

describe('acesso às rotas da conta', () => {
  const routes = [
    ['GET', '/api/account/security'],
    ['POST', '/api/account/totp'],
    ['POST', '/api/account/totp/confirm'],
    ['DELETE', '/api/account/totp'],
    ['POST', '/api/account/recovery-codes'],
    ['POST', '/api/account/recovery-key'],
  ] as const;

  it.each(routes)('%s %s recusa quem não entrou', async (method, path) => {
    const response = await call(method, path);
    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe('not_signed_in');
  });

  it.each(routes.slice(1))('%s %s exige identidade confirmada há pouco', async (method, path) => {
    await env.DB.prepare('UPDATE sessions SET verified_at = verified_at - ?')
      .bind(CONFIRMATION_LIFETIME + 1000)
      .run();
    const response = await call(method, path, { cookie, body: { code: '123456' } });
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('confirmation_required');
  });
});
