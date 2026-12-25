import { activityPageSchema, sessionStateSchema } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { newId } from '../../ids';

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const CLOUDFLARE = { kind: 'cloudflare' };
const MEMBER = { name: 'Caio', role: 'member' };
const PROVIDER = '/api/sending-domains/example.com';

/** Toda rota de administração, com o menor papel que a alcança. Rota nova entra aqui. */
const ADMIN_ROUTES = [
  { method: 'GET', path: '/api/activities', minimum: 'admin' },
  { method: 'GET', path: '/api/backups', minimum: 'admin' },
  { method: 'GET', path: '/api/managed-mailboxes', minimum: 'admin' },
  { method: 'POST', path: '/api/managed-mailboxes', minimum: 'admin', body: { name: 'Nova' } },
  { method: 'GET', path: '/api/overview', minimum: 'admin' },
  { method: 'GET', path: '/api/version', minimum: 'admin' },
  { method: 'GET', path: '/api/people', minimum: 'admin' },
  { method: 'POST', path: '/api/people/invites', minimum: 'admin', body: MEMBER },
  { method: 'GET', path: '/api/sending-domains', minimum: 'owner' },
  { method: 'GET', path: '/api/domains', minimum: 'owner' },
  { method: 'DELETE', path: '/api/cloudflare-token', minimum: 'owner' },
  { method: 'PUT', path: PROVIDER, minimum: 'owner', body: CLOUDFLARE },
] as const;

let owner: string;
let other: string;

const setRole = (role: string) =>
  run('UPDATE users SET role = ? WHERE email = ?', role, 'rui@example.com');

async function activities(cookie = owner, cursor?: string) {
  const query = cursor === undefined ? '' : `?cursor=${cursor}`;
  const response = await call('GET', `/api/activities${query}`, { cookie });
  return activityPageSchema.parse(await response.json());
}

beforeEach(async () => {
  await resetDatabase();
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     SELECT ?, 'Rui', 'rui@example.com', password_hash, 1 FROM users`,
    newId(),
  );
  other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
  const mailbox = newId();
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Caixa', 0)", mailbox);
  await run("INSERT INTO addresses (address, mailbox_id) VALUES ('ana@example.com', ?)", mailbox);
});

/** Dependem do que já existe: os testes de cada módulo conferem o resto. */
it.each([
  ['PUT', `/api/people/${newId()}/role`, { role: 'admin' }],
  ['PUT', `/api/people/${newId()}/status`, { status: 'disabled' }],
  ['DELETE', `/api/people/invites/${newId()}`, undefined],
  ['GET', '/api/domains/example.com/receiving', undefined],
  ['POST', '/api/domains/example.com/receiving', { host: 'example.com', version: 'x' }],
  ['POST', '/api/domains/example.com/route', { address: null, from: { kind: 'none' } }],
  ['PUT', '/api/domains/example.com/subaddressing', { isOn: true }],
  ['POST', `/api/overview/failed-deliveries/${newId()}/retry`, undefined],
  ['PUT', `/api/managed-mailboxes/${newId()}/name`, { name: 'x' }],
  ['PUT', `/api/managed-mailboxes/${newId()}/status`, { status: 'deleting' }],
  ['POST', `/api/managed-mailboxes/${newId()}/addresses`, { address: 'a@example.com' }],
  ['DELETE', `/api/managed-mailboxes/${newId()}/addresses/a@example.com`, undefined],
  ['PUT', `/api/managed-mailboxes/${newId()}/members/${newId()}`, undefined],
  ['DELETE', `/api/managed-mailboxes/${newId()}/members/${newId()}`, undefined],
  ['POST', '/api/backups', undefined],
  ['GET', `/api/backups/${newId()}/download`, undefined],
  ['POST', `/api/backups/${newId()}/download`, undefined],
])('%s %s recusa um membro', async (method, path, body) => {
  expect((await call(method, path, { body })).status).toBe(401);
  expect((await call(method, path, { cookie: other, body })).status).toBe(403);
});

describe('papéis', () => {
  it('quem configura a instalação é o dono, e os demais começam como membros', async () => {
    const roles = await Promise.all(
      [owner, other].map(async (cookie) => {
        const response = await call('GET', '/api/session', { cookie });
        const state = sessionStateSchema.parse(await response.json());
        return state.status === 'signed_in' && state.user.role;
      }),
    );
    expect(roles).toEqual(['owner', 'member']);
  });

  it.each(ADMIN_ROUTES)(
    '$method $path exige $minimum',
    async ({ method, path, minimum, ...rest }) => {
      const ask = async (cookie?: string) => call(method, path, { cookie, ...rest });
      expect((await ask()).status).toBe(401);
      const refused = await ask(other);
      expect([refused.status, await errorCode(refused)]).toEqual([403, 'role_required']);
      // O papel vale já no pedido seguinte, sem entrar de novo.
      await setRole('admin');
      expect((await ask(other)).status === 403).toBe(minimum === 'owner');
      expect((await ask(owner)).ok).toBe(true);
    },
  );

  it('mudar o perfil não muda o papel', async () => {
    const profile = { name: 'Rui', email: 'rui@example.com' };
    const body = { ...profile, role: 'owner' };
    expect((await call('PUT', '/api/account/profile', { cookie: other, body })).status).toBe(400);
    const saved = await call('PUT', '/api/account/profile', { cookie: other, body: profile });
    expect(await saved.json()).toMatchObject({ role: 'member' });
  });
});

describe('registro de atividades', () => {
  it('diz quem fez o quê, e o nome de então continua', async () => {
    expect(await activities()).toEqual({ activities: [], nextCursor: null });
    expect((await call('PUT', PROVIDER, { cookie: owner, body: CLOUDFLARE })).status).toBe(204);
    await run("UPDATE users SET name = 'Outro nome'");
    const [activity, ...rest] = (await activities()).activities;
    expect(rest).toEqual([]);
    expect(activity).toMatchObject({
      actorName: 'Ana',
      event: { kind: 'sending_provider_changed', domain: 'example.com', provider: 'cloudflare' },
    });
    expect(Date.now() - (activity?.occurredAt ?? 0)).toBeLessThan(60_000);
  });

  it('o que foi recusado não entra no registro', async () => {
    await call('PUT', PROVIDER, { cookie: other, body: CLOUDFLARE });
    await call('PUT', '/api/sending-domains/inexistente.com', { cookie: owner, body: CLOUDFLARE });
    expect((await activities()).activities).toEqual([]);
  });

  it('pagina das mais novas para as mais antigas', async () => {
    const event = JSON.stringify({
      kind: 'sending_provider_changed',
      domain: 'example.com',
      provider: 'smtp',
    });
    const id = (index: number) => `019b4d5e-0000-7000-8000-${index.toString().padStart(12, '0')}`;
    await env.DB.batch(
      Array.from({ length: 60 }, (_, index) =>
        env.DB.prepare(
          "INSERT INTO audit_log (id, occurred_at, actor_id, actor_name, event) VALUES (?, ?, 'x', 'Ana', ?)",
        ).bind(id(index), index, event),
      ),
    );
    const first = await activities();
    expect(first.activities.map(({ occurredAt }) => occurredAt).slice(0, 2)).toEqual([59, 58]);
    expect(first.nextCursor).toBe(id(10));
    const second = await activities(owner, id(10));
    expect(second.activities).toHaveLength(10);
    expect(second.nextCursor).toBeNull();
    const invalid = await call('GET', '/api/activities?cursor=1', { cookie: owner });
    expect(invalid.status).toBe(400);
  });
});
