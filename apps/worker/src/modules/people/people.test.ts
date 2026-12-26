import {
  activityPageSchema,
  inviteCreatedSchema,
  peopleSchema,
  type InviteCreated,
  type Role,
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
  SETUP,
  signIn,
} from '../../../test/api';
import { newId } from '../../ids';
import { removeExpiredPeople } from './people.service';

const DAY = 24 * 60 * 60_000;
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();
const count = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .first<number>('n');

let owner: string;
let ownerId: string;

/** Cria a conta direto no banco, com a mesma senha do dono, e entra. */
async function addPerson(name: string, role: Role) {
  const id = newId();
  const email = `${name.toLowerCase()}@example.com`;
  await run(
    `INSERT INTO users (id, name, email, role, password_hash, created_at)
     SELECT ?, ?, ?, ?, password_hash, 1 FROM users WHERE id = ?`,
    id,
    name,
    email,
    role,
    ownerId,
  );
  return { id, email, cookie: cookieOf(await signIn(OWNER.password, { email })) };
}

const change = (cookie: string, id: string, field: 'role' | 'status', value: string) =>
  call('PUT', `/api/people/${id}/${field}`, { cookie, body: { [field]: value } });

const invite = (cookie = owner, role = 'member', name = 'Caio') =>
  call('POST', '/api/people/invites', { cookie, body: { name, role } });
const invited = async (cookie = owner, role = 'member'): Promise<InviteCreated> =>
  inviteCreatedSchema.parse(await (await invite(cookie, role)).json());

const ACCOUNT = { name: 'Caio Lima', email: 'caio@example.com', password: 'outra frase longa' };
const accept = (token: string, account = ACCOUNT) =>
  call('POST', '/api/invitation/accept', { body: { token, ...account } });

async function people(cookie = owner) {
  return peopleSchema.parse(await (await call('GET', '/api/people', { cookie })).json());
}

async function events() {
  const response = await call('GET', '/api/activities', { cookie: owner });
  const { activities } = activityPageSchema.parse(await response.json());
  return activities.map(({ actorName, event }) => [actorName, event.kind]);
}

beforeEach(async () => {
  await resetDatabase();
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  ownerId = (await env.DB.prepare('SELECT id FROM users').first<string>('id')) ?? '';
});

describe('convites', () => {
  it('vale uma vez, cria a conta com o papel escolhido e já entra', async () => {
    const { token, invite: created } = await invited(owner, 'admin');
    expect(created.expiresAt - Date.now()).toBeGreaterThan(6.9 * DAY);
    expect(JSON.stringify(await people())).not.toContain(token);
    const row = await env.DB.prepare('SELECT * FROM invites').first();
    expect(JSON.stringify(row)).not.toContain(token);

    const opened = await call('POST', '/api/invitation', { body: { token } });
    expect(await opened.json()).toEqual({ name: 'Caio' });
    const response = await accept(token);
    expect(await response.json()).toMatchObject({
      user: { name: 'Caio Lima', email: 'caio@example.com', role: 'admin' },
      recoveryKey: expect.stringMatching(/^[A-Z2-7]{32}$/) as string,
    });
    expect(await sessionStatus(cookieOf(response))).toBe('signed_in');
    expect((await signIn(ACCOUNT.password, { email: ACCOUNT.email })).status).toBe(200);

    const again = await accept(token, { ...ACCOUNT, email: 'outro@example.com' });
    expect([again.status, await errorCode(again)]).toEqual([404, 'invalid_invite']);
    expect((await people()).invites).toEqual([]);
    expect(await events()).toEqual([
      ['Caio Lima', 'person_joined'],
      ['Ana', 'person_invited'],
    ]);
  });

  it('dois aceites juntos criam uma conta só', async () => {
    const { token } = await invited();
    const responses = await Promise.all(
      ['a@example.com', 'b@example.com'].map((email) => accept(token, { ...ACCOUNT, email })),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 404]);
    expect((await people()).people).toHaveLength(2);
  });

  it('e-mail repetido não gasta o convite', async () => {
    const { token } = await invited();
    const taken = await accept(token, { ...ACCOUNT, email: OWNER.email });
    expect([taken.status, await errorCode(taken)]).toEqual([409, 'email_taken']);
    expect((await accept(token)).status).toBe(200);
  });

  it('vencido, cancelado ou inventado não abre', async () => {
    const expired = await invited();
    await run('UPDATE invites SET expires_at = ?', Date.now() - 1);
    const cancelled = await invited();
    const path = `/api/people/invites/${cancelled.invite.id}`;
    expect((await call('DELETE', path, { cookie: owner })).status).toBe(204);
    expect((await call('DELETE', path, { cookie: owner })).status).toBe(404);
    for (const token of [expired.token, cancelled.token, 'a'.repeat(43)]) {
      expect((await call('POST', '/api/invitation', { body: { token } })).status).toBe(404);
      expect((await accept(token)).status).toBe(404);
    }
    expect((await people()).people).toHaveLength(1);
    // O vencido saiu do banco quando o seguinte foi criado.
    expect(await count('SELECT count(*) n FROM invites')).toBe(0);
  });

  it('nenhum link cria um dono, e o admin só convida membros', async () => {
    const admin = await addPerson('Bia', 'admin');
    expect((await invite(owner, 'owner')).status).toBe(400);
    expect((await invite(admin.cookie, 'admin')).status).toBe(403);
    const fromOwner = await invited(owner, 'admin');
    const path = `/api/people/invites/${fromOwner.invite.id}`;
    expect((await call('DELETE', path, { cookie: admin.cookie })).status).toBe(403);
    expect((await invite(admin.cookie)).status).toBe(201);
  });

  it.each([
    ['desativado', 'status', 'disabled'],
    ['rebaixado', 'role', 'member'],
  ] as const)('o convite de um admin %s deixa de valer', async (_, field, value) => {
    const admin = await addPerson('Bia', 'admin');
    const { token } = await invited(admin.cookie);
    expect((await change(owner, admin.id, field, value)).status).toBe(204);
    expect((await accept(token)).status).toBe(404);
    expect((await people()).invites).toEqual([]);
  });

  it('limita as tentativas por rede', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 32; index += 1) {
      const body = { token: 'a'.repeat(43) };
      statuses.push((await call('POST', '/api/invitation', { body })).status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('papel e situação', () => {
  it('desativar encerra as sessões na hora, e reativar devolve o acesso', async () => {
    const bia = await addPerson('Bia', 'member');
    expect((await change(owner, bia.id, 'status', 'disabled')).status).toBe(204);
    expect(await sessionStatus(bia.cookie)).toBe('signed_out');
    expect(await count('SELECT count(*) n FROM sessions WHERE user_id = ?', bia.id)).toBe(0);
    const refused = await signIn(OWNER.password, { email: bia.email });
    expect([refused.status, await errorCode(refused)]).toEqual([403, 'account_disabled']);
    // Com a senha errada, a resposta não conta que a conta existe.
    expect(await errorCode(await signIn('errada', { email: bia.email }))).toBe(
      'invalid_credentials',
    );
    // Mesmo que uma sessão sobrasse, ela não valeria.
    await run('UPDATE sessions SET user_id = ? WHERE user_id = ?', bia.id, ownerId);
    expect(await sessionStatus(owner)).toBe('signed_out');
    await run('UPDATE sessions SET user_id = ?', ownerId);

    expect((await change(owner, bia.id, 'status', 'active')).status).toBe(204);
    expect((await signIn(OWNER.password, { email: bia.email })).status).toBe(200);
  });

  it('a chave de recuperação não abre uma conta desativada nem é gasta', async () => {
    const { token } = await invited();
    const { recoveryKey, user } = await (
      await accept(token)
    ).json<{
      recoveryKey: string;
      user: { id: string };
    }>();
    await change(owner, user.id, 'status', 'disabled');
    const body = { email: ACCOUNT.email, recoveryKey, password: 'uma senha bem nova' };
    const refused = await call('POST', '/api/recovery', { body });
    expect([refused.status, await errorCode(refused)]).toEqual([403, 'account_disabled']);
    await change(owner, user.id, 'status', 'active');
    expect((await call('POST', '/api/recovery', { body })).status).toBe(200);
  });

  it('o admin cuida só de membros e não promove ninguém', async () => {
    const admin = await addPerson('Bia', 'admin');
    const peer = await addPerson('Davi', 'admin');
    const member = await addPerson('Rui', 'member');
    for (const id of [ownerId, peer.id, admin.id]) {
      const refused = await change(admin.cookie, id, 'status', 'disabled');
      expect([refused.status, await errorCode(refused)]).toEqual([403, 'role_required']);
    }
    expect((await change(admin.cookie, member.id, 'role', 'admin')).status).toBe(403);
    expect((await change(admin.cookie, member.id, 'status', 'disabled')).status).toBe(204);
    expect(await events()).toEqual([['Bia', 'person_status_changed']]);
  });

  it('ninguém muda a própria conta, então sempre sobra um dono', async () => {
    expect((await change(owner, ownerId, 'role', 'member')).status).toBe(403);
    expect((await change(owner, ownerId, 'status', 'deleting')).status).toBe(403);
    const second = await addPerson('Bia', 'member');
    expect((await change(owner, second.id, 'role', 'owner')).status).toBe(204);
    // Os dois se rebaixam ao mesmo tempo.
    await Promise.all([
      change(owner, second.id, 'role', 'member'),
      change(second.cookie, ownerId, 'role', 'member'),
    ]);
    expect(await count("SELECT count(*) n FROM users WHERE role = 'owner'")).toBe(1);
  });

  it('recusa quem não existe, valor inválido e identidade não confirmada', async () => {
    const bia = await addPerson('Bia', 'member');
    expect((await change(owner, newId(), 'role', 'admin')).status).toBe(404);
    expect((await change(owner, 'x', 'role', 'admin')).status).toBe(404);
    expect((await change(owner, bia.id, 'role', 'rei')).status).toBe(400);
    await run('UPDATE sessions SET verified_at = 0');
    for (const response of [await change(owner, bia.id, 'status', 'disabled'), await invite()]) {
      expect(await errorCode(response)).toBe('confirmation_required');
    }
  });
});

describe('exclusão', () => {
  it('tem prazo, dá para restaurar, e só depois apaga', async () => {
    const bia = await addPerson('Bia', 'member');
    const draft = newId();
    await run(
      `INSERT INTO drafts (id, user_id, from_address, recipients, subject, text, updated_at)
       VALUES (?, ?, '', '{}', '', '', 0)`,
      draft,
      bia.id,
    );
    await env.RAW.put(`drafts/${draft}/a`, 'x');
    const mailbox = newId();
    await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Caixa', 0)", mailbox);
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', mailbox, bia.id);

    await change(owner, bia.id, 'status', 'deleting');
    expect(await sessionStatus(bia.cookie)).toBe('signed_out');
    const listed = (await people()).people.find(({ id }) => id === bia.id);
    expect(listed?.status).toBe('deleting');
    expect((listed?.deletesAt ?? 0) - Date.now()).toBeGreaterThan(29.9 * DAY);

    await removeExpiredPeople(env, Date.now() + 29 * DAY);
    expect((await people()).people).toHaveLength(2);
    await change(owner, bia.id, 'status', 'active');
    await removeExpiredPeople(env, Date.now() + 31 * DAY);
    expect((await people()).people).toHaveLength(2);

    await change(owner, bia.id, 'status', 'deleting');
    await removeExpiredPeople(env, Date.now() + 31 * DAY);
    expect((await people()).people.map(({ id }) => id)).toEqual([ownerId]);
    expect(await count('SELECT count(*) n FROM drafts')).toBe(0);
    expect(await env.RAW.head(`drafts/${draft}/a`)).toBeNull();
    // A caixa não é da pessoa: continua com as mensagens.
    expect(await count('SELECT count(*) n FROM mailboxes')).toBe(1);
    expect((await events())[0]).toEqual(['Andoriko', 'person_deleted']);
  });
});
