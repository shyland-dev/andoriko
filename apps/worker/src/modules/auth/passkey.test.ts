import { accountOpenedSchema, passkeyListSchema } from '@andoriko/contracts';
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
} from '../../../test/api';
import { TestAuthenticator, type DeviceOptions } from '../../../test/authenticator';
import { ATTEMPT_POLICIES } from './auth.service';
import { CONFIRMATION_LIFETIME } from './require-user';

const ACCOUNT = '/api/account/passkeys';
const SESSION = '/api/session/passkey';

let cookie: string;
let recoveryKey: string;
let device: TestAuthenticator;

async function challengeOf(response: Response): Promise<string> {
  return (await response.json<{ challenge: string }>()).challenge;
}

const registrationChallenge = async () =>
  challengeOf(await call('POST', `${ACCOUNT}/options`, { cookie }));
const signInChallenge = async () => challengeOf(await call('POST', `${SESSION}/options`));

async function register(options?: DeviceOptions): Promise<Response> {
  const credential = await device.register(await registrationChallenge(), options);
  return call('POST', ACCOUNT, { cookie, body: { name: 'Notebook', credential } });
}

async function enter(options?: DeviceOptions, challenge?: string): Promise<Response> {
  const credential = await device.signIn(challenge ?? (await signInChallenge()), options);
  return call('POST', SESSION, { body: { credential } });
}

async function list(as = cookie) {
  const response = await call('GET', ACCOUNT, { cookie: as });
  return passkeyListSchema.parse(await response.json()).passkeys;
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await resetDatabase();
  device = await TestAuthenticator.create();
  const response = await call('POST', '/api/setup', { body: SETUP });
  cookie = cookieOf(response);
  ({ recoveryKey } = accountOpenedSchema.parse(await response.json()));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cadastro de passkey', () => {
  it('cadastra, lista e entra sem senha nem código', async () => {
    expect((await register()).status).toBe(204);
    expect(await list()).toMatchObject([{ id: device.id, name: 'Notebook', lastUsedAt: null }]);

    const response = await enter();
    expect(response.status).toBe(200);
    expect(await sessionStatus(cookieOf(response))).toBe('signed_in');
    expect((await list())[0]?.lastUsedAt).toBeGreaterThan(0);
  });

  it.each([
    ['outra origem', { origin: 'https://evil.example' }],
    ['outro domínio', { domain: 'evil.example' }],
    ['sem biometria ou PIN', { verified: false }],
  ])('recusa %s', async (_case, options) => {
    const response = await register(options);
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('invalid_passkey');
    expect(await list()).toEqual([]);
  });

  it('não aceita o mesmo desafio duas vezes, nem um desafio de entrada', async () => {
    const challenge = await registrationChallenge();
    const send = async (value: string) =>
      call('POST', ACCOUNT, {
        cookie,
        body: { name: 'x', credential: await device.register(value) },
      });
    expect((await send(challenge)).status).toBe(204);
    expect((await send(challenge)).status).toBe(400);
    expect((await send(await signInChallenge())).status).toBe(400);
  });

  it('avisa quando já está cadastrada', async () => {
    await register();
    expect(await errorCode(await register())).toBe('passkey_exists');
  });
});

describe('entrada com passkey', () => {
  beforeEach(async () => {
    await register();
  });

  it.each([
    ['outra origem', { origin: 'https://evil.example' }],
    ['outro domínio', { domain: 'evil.example' }],
    ['sem biometria ou PIN', { verified: false }],
  ])('recusa %s', async (_case, options) => {
    expect(await errorCode(await enter(options))).toBe('invalid_passkey');
  });

  it('recusa desafio repetido, vencido, inventado ou de cadastro', async () => {
    const challenge = await signInChallenge();
    expect((await enter({}, challenge)).status).toBe(200);
    expect((await enter({}, challenge)).status).toBe(401);
    expect((await enter({}, 'aW52ZW50YWRv')).status).toBe(401);
    expect((await enter({}, await registrationChallenge())).status).toBe(401);

    const expired = await signInChallenge();
    await env.DB.prepare('UPDATE passkey_challenges SET expires_at = 1').run();
    expect((await enter({}, expired)).status).toBe(401);
  });

  it('recusa assinatura de outra chave', async () => {
    const other = await TestAuthenticator.create();
    const forged = { ...(await other.signIn(await signInChallenge())), id: device.id };
    const response = await call('POST', SESSION, {
      body: { credential: { ...forged, rawId: device.id } },
    });
    expect(response.status).toBe(401);
  });

  it('continua disponível quando a senha da conta está bloqueada', async () => {
    await setAttempts(`account:${OWNER.email}`, ATTEMPT_POLICIES.account.limit);
    expect((await enter()).status).toBe(200);
  });

  it('limita os pedidos de desafio por rede', async () => {
    await env.DB.prepare('DELETE FROM access_attempts').run();
    await setAttempts('passkey:192.0.2.1', ATTEMPT_POLICIES.passkey.limit);
    expect((await call('POST', `${SESSION}/options`)).status).toBe(429);
  });
});

describe('remoção e acesso', () => {
  it('a passkey removida deixa de entrar', async () => {
    await register();
    expect((await call('DELETE', `${ACCOUNT}/${device.id}`, { cookie })).status).toBe(204);
    expect((await enter()).status).toBe(401);
    expect((await call('DELETE', `${ACCOUNT}/${device.id}`, { cookie })).status).toBe(404);
  });

  it('recuperar a conta remove as passkeys', async () => {
    await register();
    await call('POST', '/api/recovery', {
      body: { email: OWNER.email, recoveryKey, password: 'outra frase bem longa' },
    });
    expect((await enter()).status).toBe(401);
  });

  it('uma conta não vê nem remove a passkey de outra', async () => {
    await register();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO users (id, name, email, password_hash, created_at) VALUES ('outra', 'Bia', 'bia@example.com', 'x', 0)",
      ),
      env.DB.prepare("UPDATE sessions SET user_id = 'outra'"),
    ]);
    expect(await env.DB.prepare('SELECT count(*) AS total FROM passkeys').first('total')).toBe(1);
    const response = await call('GET', ACCOUNT, { cookie });
    expect(await response.json()).toEqual({ passkeys: [] });
    expect((await call('DELETE', `${ACCOUNT}/${device.id}`, { cookie })).status).toBe(404);
    expect((await enter()).status).toBe(200);
  });

  const routes = [
    ['GET', ACCOUNT],
    ['POST', ACCOUNT],
    ['POST', `${ACCOUNT}/options`],
    ['DELETE', `${ACCOUNT}/x`],
  ] as const;

  it.each(routes)('%s %s recusa quem não entrou', async (method, path) => {
    expect(await errorCode(await call(method, path))).toBe('not_signed_in');
  });

  it.each(routes.slice(1))('%s %s exige identidade confirmada há pouco', async (method, path) => {
    await env.DB.prepare('UPDATE sessions SET verified_at = verified_at - ?')
      .bind(CONFIRMATION_LIFETIME + 1000)
      .run();
    expect(await errorCode(await call(method, path, { cookie }))).toBe('confirmation_required');
  });
});
