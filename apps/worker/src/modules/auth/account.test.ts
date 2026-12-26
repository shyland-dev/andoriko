import { accountOpenedSchema, sessionListSchema } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  OWNER,
  resetDatabase,
  sessionStatus,
  setAttempts,
  SETUP,
  signIn,
} from '../../../test/api';
import { TestAuthenticator } from '../../../test/authenticator';
import { ATTEMPT_POLICIES, LAST_SEEN_INTERVAL } from './auth.service';
import { CONFIRMATION_LIFETIME } from './require-user';

const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
const CONFIRMATION = '/api/account/confirmation';
const NEW_PASSWORD = 'outra frase bem longa';

let cookie: string;

const enter = async () => cookieOf(await signIn(OWNER.password, { userAgent: FIREFOX }));

async function sessionsOf(as: string) {
  const response = await call('GET', '/api/account/sessions', { cookie: as });
  return sessionListSchema.parse(await response.json()).sessions;
}

/** Simula o tempo passando desde a última confirmação. */
async function expireConfirmation(): Promise<void> {
  await env.DB.prepare('UPDATE sessions SET verified_at = verified_at - ?')
    .bind(CONFIRMATION_LIFETIME + 1000)
    .run();
}

const changePassword = (password = NEW_PASSWORD) =>
  call('PUT', '/api/account/password', { cookie, body: { password } });

/** Cria outra conta e passa a sessão atual para ela. */
async function becomeSomeoneElse(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO users (id, name, email, password_hash, created_at) VALUES ('outra', 'Bia', 'bia@example.com', 'x', 0)",
    ),
    env.DB.prepare(
      "UPDATE sessions SET user_id = 'outra' WHERE id = (SELECT id FROM sessions ORDER BY created_at, id LIMIT 1)",
    ),
  ]);
}

beforeEach(async () => {
  await resetDatabase();
  const response = await call('POST', '/api/setup', { body: SETUP });
  cookie = cookieOf(response);
  accountOpenedSchema.parse(await response.json());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sessões', () => {
  it('lista o dispositivo e marca a sessão atual', async () => {
    const other = await enter();
    const sessions = await sessionsOf(other);
    expect(sessions).toHaveLength(2);
    expect((await sessionsOf(cookie))[0]?.current).toBe(true);
    expect(sessions[0]).toMatchObject({
      current: true,
      browser: 'Firefox',
      system: 'Linux',
    });
  });

  it('a sessão encerrada perde o acesso no pedido seguinte', async () => {
    const other = await enter();
    const target = (await sessionsOf(cookie)).find(({ current }) => !current);
    const path = `/api/account/sessions/${target?.id ?? ''}`;
    expect((await call('DELETE', path, { cookie })).status).toBe(204);
    expect(await errorCode(await call('GET', '/api/account/security', { cookie: other }))).toBe(
      'not_signed_in',
    );
    expect(await sessionStatus(other)).toBe('signed_out');
    expect(await sessionStatus(cookie)).toBe('signed_in');
    expect((await call('DELETE', path, { cookie })).status).toBe(404);
  });

  it('encerra todas as outras e mantém a atual', async () => {
    const others = [await enter(), await enter()];
    expect((await call('DELETE', '/api/account/sessions', { cookie })).status).toBe(204);
    for (const other of others) expect(await sessionStatus(other)).toBe('signed_out');
    expect(await sessionsOf(cookie)).toHaveLength(1);
  });

  it('uma conta não vê nem encerra a sessão de outra', async () => {
    const owner = await enter();
    const [target] = (await sessionsOf(owner)).filter(({ current }) => current);
    await becomeSomeoneElse();
    expect(await sessionsOf(cookie)).toHaveLength(1);
    const path = `/api/account/sessions/${target?.id ?? ''}`;
    expect((await call('DELETE', path, { cookie })).status).toBe(404);
    expect((await call('DELETE', '/api/account/sessions', { cookie })).status).toBe(204);
    expect(await sessionStatus(owner)).toBe('signed_in');
  });

  it('atualiza o último uso só depois do intervalo', async () => {
    const read = () => env.DB.prepare('SELECT last_seen_at FROM sessions').first('last_seen_at');
    const before = await read();
    await sessionStatus(cookie);
    expect(await read()).toBe(before);
    await env.DB.prepare('UPDATE sessions SET last_seen_at = last_seen_at - ?')
      .bind(LAST_SEEN_INTERVAL + 1000)
      .run();
    await sessionStatus(cookie);
    expect(await read()).toBeGreaterThanOrEqual(Number(before));
  });
});

describe('perfil', () => {
  const save = (name: string, email: string) =>
    call('PUT', '/api/account/profile', { cookie, body: { name, email } });

  it('troca o nome sem confirmar e o e-mail só confirmando', async () => {
    await expireConfirmation();
    expect((await save('Ana Maria', OWNER.email)).status).toBe(200);
    expect(await errorCode(await save('Ana', 'nova@example.com'))).toBe('confirmation_required');

    expect(
      (await call('POST', CONFIRMATION, { cookie, body: { password: OWNER.password } })).status,
    ).toBe(204);
    const response = await save('Ana', 'Nova@Example.com');
    expect(await response.json()).toMatchObject({ name: 'Ana', email: 'nova@example.com' });
    expect((await signIn(OWNER.password)).status).toBe(401);
    expect((await signIn(OWNER.password, { email: 'nova@example.com' })).status).toBe(200);
  });

  it('recusa e-mail de outra conta', async () => {
    await enter();
    await becomeSomeoneElse();
    const response = await save('Bia', OWNER.email);
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('email_taken');
  });
});

describe('senha', () => {
  it('troca a senha e encerra as outras sessões', async () => {
    const other = await enter();
    expect((await changePassword()).status).toBe(204);
    expect(await sessionStatus(other)).toBe('signed_out');
    expect(await sessionStatus(cookie)).toBe('signed_in');
    expect((await signIn(OWNER.password)).status).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
  });

  it('exige identidade confirmada e o tamanho mínimo', async () => {
    expect((await changePassword('curta')).status).toBe(400);
    await expireConfirmation();
    expect(await errorCode(await changePassword())).toBe('confirmation_required');
  });
});

describe('confirmar a identidade', () => {
  const confirm = (password: string) => call('POST', CONFIRMATION, { cookie, body: { password } });

  it('libera a ação só na sessão que confirmou', async () => {
    const other = await enter();
    await expireConfirmation();
    expect(await errorCode(await confirm('errada'))).toBe('invalid_credentials');
    expect(await errorCode(await changePassword())).toBe('confirmation_required');
    expect((await confirm(OWNER.password)).status).toBe(204);
    const response = await call('PUT', '/api/account/password', {
      cookie: other,
      body: { password: NEW_PASSWORD },
    });
    expect(await errorCode(response)).toBe('confirmation_required');
    expect((await changePassword()).status).toBe(204);
  });

  it('conta no mesmo limite de tentativas da entrada', async () => {
    await setAttempts(`account:${OWNER.email}`, ATTEMPT_POLICIES.account.limit);
    expect((await confirm(OWNER.password)).status).toBe(429);
  });

  it('pede o segundo fator quando a conta usa', async () => {
    await env.DB.prepare(
      "INSERT INTO totp_secrets (user_id, sealed_secret, confirmed_at) SELECT id, 'x', 1 FROM users",
    ).run();
    expect(await errorCode(await confirm(OWNER.password))).toBe('second_factor_required');
  });

  it('aceita uma passkey da própria conta, com o desafio desta operação', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const device = await TestAuthenticator.create();
    const challengeOf = async (path: string) =>
      (await (await call('POST', path, { cookie })).json<{ challenge: string }>()).challenge;
    const credential = await device.register(await challengeOf('/api/account/passkeys/options'));
    await call('POST', '/api/account/passkeys', { cookie, body: { name: 'x', credential } });
    await expireConfirmation();

    const send = async (challenge: string) =>
      call('POST', `${CONFIRMATION}/passkey`, {
        cookie,
        body: { credential: await device.signIn(challenge) },
      });
    expect((await send(await challengeOf('/api/session/passkey/options'))).status).toBe(401);
    expect(await errorCode(await changePassword())).toBe('confirmation_required');
    expect((await send(await challengeOf(`${CONFIRMATION}/passkey/options`))).status).toBe(204);
    expect((await changePassword()).status).toBe(204);
  });

  it('recusa a passkey de outra conta', async () => {
    const device = await TestAuthenticator.create();
    const owner = await enter();
    const challengeOf = async (path: string, as: string) =>
      (await (await call('POST', path, { cookie: as })).json<{ challenge: string }>()).challenge;
    const credential = await device.register(
      await challengeOf('/api/account/passkeys/options', owner),
    );
    await call('POST', '/api/account/passkeys', { cookie: owner, body: { name: 'x', credential } });
    await becomeSomeoneElse();
    const challenge = await challengeOf(`${CONFIRMATION}/passkey/options`, cookie);
    const response = await call('POST', `${CONFIRMATION}/passkey`, {
      cookie,
      body: { credential: await device.signIn(challenge) },
    });
    expect(await errorCode(response)).toBe('invalid_passkey');
  });
});

it.each([
  ['PUT', '/api/account/profile'],
  ['PUT', '/api/account/password'],
  ['GET', '/api/account/sessions'],
  ['DELETE', '/api/account/sessions'],
  ['DELETE', '/api/account/sessions/x'],
  ['POST', CONFIRMATION],
  ['POST', `${CONFIRMATION}/passkey`],
  ['POST', `${CONFIRMATION}/passkey/options`],
])('%s %s recusa quem não entrou', async (method, path) => {
  expect(await errorCode(await call(method, path))).toBe('not_signed_in');
});
