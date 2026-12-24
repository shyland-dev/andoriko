import { apiErrorSchema, sessionStateSchema } from '@andoriko/contracts';
import { applyD1Migrations } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../app';
import { ATTEMPT_LIMITS, ATTEMPT_WINDOW, SESSION_LIFETIME } from './auth.service';

const ORIGIN = 'https://mail.example.com';
const OWNER = { name: 'Ana', email: 'ana@example.com', password: 'uma frase bem longa' };
const SETUP = { ...OWNER, code: 'teste codigo de uso unico' };

interface CallOptions {
  body?: unknown;
  cookie?: string | undefined;
  ip?: string;
  origin?: string | null;
}

function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const { body, cookie, ip = '192.0.2.1', origin = ORIGIN } = options;
  const headers = new Headers({ 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  if (cookie !== undefined) headers.set('Cookie', cookie);
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
  });
}

const signIn = (password: string, options: CallOptions & { email?: string } = {}) =>
  call('POST', '/api/session', {
    ...options,
    body: { email: options.email ?? OWNER.email, password },
  });

function cookieOf(response: Response): string {
  return response.headers.get('Set-Cookie')?.split(';')[0] ?? '';
}

async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).error.code;
}

async function sessionStatus(cookie?: string): Promise<string> {
  const response = await call('GET', '/api/session', { cookie });
  return sessionStateSchema.parse(await response.json()).status;
}

/** Deixa a conta já com o número de tentativas pedido, sem gastar tempo com o hash. */
async function setAttempts(key: string, count: number, resetsAt = Date.now() + ATTEMPT_WINDOW) {
  await env.DB.prepare('INSERT INTO access_attempts (key, count, resets_at) VALUES (?, ?, ?)')
    .bind(key, count, resetsAt)
    .run();
}

beforeEach(async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.batch(
    ['sessions', 'users', 'access_attempts'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('primeira configuração', () => {
  it('cria o dono e já entra, com o cookie protegido', async () => {
    expect(await sessionStatus()).toBe('setup');

    const response = await call('POST', '/api/setup', { body: SETUP });
    expect(response.status).toBe(200);
    expect(sessionStateSchema.parse(await response.json())).toMatchObject({
      status: 'signed_in',
      user: { name: 'Ana', email: 'ana@example.com' },
    });
    const cookie = response.headers.get('Set-Cookie') ?? '';
    for (const part of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) {
      expect(cookie).toContain(part);
    }
    expect(await sessionStatus(cookieOf(response))).toBe('signed_in');
    expect(await sessionStatus()).toBe('signed_out');
  });

  it('não abre duas vezes, nem com o código certo', async () => {
    await call('POST', '/api/setup', { body: SETUP });
    const again = await call('POST', '/api/setup', {
      body: { ...SETUP, email: 'intruso@example.com' },
    });
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('setup_closed');
  });

  it('cria uma conta só quando dois pedidos chegam juntos', async () => {
    const responses = await Promise.all(
      ['a@example.com', 'b@example.com', 'c@example.com'].map((email) =>
        call('POST', '/api/setup', { body: { ...SETUP, email } }),
      ),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
    expect(await env.DB.prepare('SELECT count(*) AS total FROM users').first('total')).toBe(1);
  });

  it('recusa código errado e bloqueia a rede depois do limite', async () => {
    const wrong = { body: { ...SETUP, code: 'X'.repeat(24) } };
    for (let attempt = 0; attempt < ATTEMPT_LIMITS.setup; attempt += 1) {
      const response = await call('POST', '/api/setup', wrong);
      expect(await errorCode(response)).toBe('invalid_setup_code');
    }
    expect((await call('POST', '/api/setup', { body: SETUP })).status).toBe(429);
    expect(await sessionStatus()).toBe('setup');
  });

  it('fica bloqueada se o código não foi configurado', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await createApp().request(
      `${ORIGIN}/api/setup`,
      { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify(SETUP) },
      { ...env, SETUP_CODE: undefined },
    );
    expect(response.status).toBe(403);
    expect(log).toHaveBeenCalledOnce();
  });

  it('não guarda a senha nem o token em texto', async () => {
    const response = await call('POST', '/api/setup', { body: SETUP });
    const token = cookieOf(response).split('=')[1] ?? '';
    const stored = JSON.stringify([
      await env.DB.prepare('SELECT * FROM users').all(),
      await env.DB.prepare('SELECT * FROM sessions').all(),
    ]);
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(stored).not.toContain(token);
    expect(stored).not.toContain(OWNER.password);
    expect(stored).toContain('scrypt$15$8$3$');
  });
});

describe('entrada com senha', () => {
  beforeEach(async () => {
    await call('POST', '/api/setup', { body: SETUP });
  });

  it('entra sem diferenciar maiúsculas no e-mail', async () => {
    const response = await signIn(OWNER.password, { email: 'ANA@example.com' });
    expect(response.status).toBe(200);
    expect(await sessionStatus(cookieOf(response))).toBe('signed_in');
  });

  it('responde igual para senha errada e para e-mail desconhecido', async () => {
    const wrongPassword = await signIn('senha errada');
    const unknownEmail = await signIn(OWNER.password, { email: 'ninguem@example.com' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.text()).toBe(await unknownEmail.text());
  });

  it('bloqueia a conta mesmo com as tentativas vindo de redes diferentes', async () => {
    for (let attempt = 0; attempt < ATTEMPT_LIMITS.account; attempt += 1) {
      const response = await signIn('senha errada', { ip: `198.51.100.${attempt.toString()}` });
      expect(response.status).toBe(401);
    }
    const blocked = await signIn(OWNER.password, { ip: '203.0.113.9' });
    expect(blocked.status).toBe(429);
    expect(await errorCode(blocked)).toBe('too_many_attempts');
    const retryAfter = Number(blocked.headers.get('Retry-After'));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(ATTEMPT_WINDOW / 1000);
  });

  it('não deixa tentativas simultâneas passarem do limite', async () => {
    await setAttempts(`account:${OWNER.email}`, ATTEMPT_LIMITS.account - 1);
    const responses = await Promise.all([1, 2, 3, 4].map(() => signIn('senha errada')));
    expect(responses.map(({ status }) => status).sort()).toEqual([401, 429, 429, 429]);
  });

  it('bloqueia a rede que tenta várias contas, sem afetar as outras redes', async () => {
    await setAttempts('network:192.0.2.1', ATTEMPT_LIMITS.network);
    expect((await signIn('x', { email: 'outra@example.com' })).status).toBe(429);
    expect((await signIn(OWNER.password)).status).toBe(429);
    expect((await signIn(OWNER.password, { ip: '203.0.113.9' })).status).toBe(200);
  });

  it('trata um /64 de IPv6 como uma rede só', async () => {
    await setAttempts('network:2001:db8:1:2::/64', ATTEMPT_LIMITS.network);
    expect((await signIn(OWNER.password, { ip: '2001:db8:1:2:aaaa::1' })).status).toBe(429);
    expect((await signIn(OWNER.password, { ip: '2001:db8:1:3::1' })).status).toBe(200);
  });

  it('uma rede bloqueada não gasta as tentativas da conta', async () => {
    await setAttempts('network:192.0.2.1', ATTEMPT_LIMITS.network);
    await signIn('senha errada');
    const row = await env.DB.prepare('SELECT count FROM access_attempts WHERE key = ?')
      .bind(`account:${OWNER.email}`)
      .first();
    expect(row).toBeNull();
  });

  it('libera quando o prazo passa e zera a conta ao entrar', async () => {
    await setAttempts(`account:${OWNER.email}`, ATTEMPT_LIMITS.account, Date.now() - 1);
    expect((await signIn(OWNER.password)).status).toBe(200);
    const { results } = await env.DB.prepare(
      "SELECT key FROM access_attempts WHERE key LIKE 'account:%'",
    ).all();
    expect(results).toEqual([]);
  });
});

describe('sessão', () => {
  it('sair encerra a sessão no servidor, e o cookie antigo deixa de valer', async () => {
    const cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
    const response = await call('DELETE', '/api/session', { cookie });
    expect(response.status).toBe(204);
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(await sessionStatus(cookie)).toBe('signed_out');
  });

  it('não vale depois do prazo nem com token inventado', async () => {
    const cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
    await env.DB.prepare('UPDATE sessions SET expires_at = expires_at - ?')
      .bind(SESSION_LIFETIME)
      .run();
    expect(await sessionStatus(cookie)).toBe('signed_out');
    expect(await sessionStatus(`__Host-andoriko_session=${'a'.repeat(43)}`)).toBe('signed_out');
  });
});

describe('proteção das escritas', () => {
  it.each([null, 'https://evil.example', 'null', `${ORIGIN}.evil.example`])(
    'recusa a origem %s',
    async (origin) => {
      for (const [method, path] of [
        ['POST', '/api/setup'],
        ['POST', '/api/session'],
        ['DELETE', '/api/session'],
      ] as const) {
        const response = await call(method, path, { origin, body: SETUP });
        expect(response.status).toBe(403);
        expect(await errorCode(response)).toBe('origin_not_allowed');
      }
    },
  );

  it('recusa corpo inválido, vazio e grande demais', async () => {
    expect((await call('POST', '/api/session', { body: { email: 1 } })).status).toBe(400);
    expect((await call('POST', '/api/session')).status).toBe(400);
    expect((await signIn('x'.repeat(20_000))).status).toBe(413);
  });
});
