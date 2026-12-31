import {
  activityPageSchema,
  mailboxCreatedSchema,
  mailboxListSchema,
  managedMailboxListSchema,
  type MailboxId,
  type Role,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, process, store } from '../../../test/mail';
import { newId } from '../../ids';
import { findSendingMailbox } from '../outbound/outbound.repository';
import { listDevices } from '../push/push.repository';
import { findMailboxByAddress, findSignature } from './mailboxes.repository';
import { removeExpiredMailboxes } from './remove-expired-mailboxes';

const DAY = 24 * 60 * 60_000;
const URL = '/api/managed-mailboxes';
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();
const count = (sql: string) => env.DB.prepare(sql).first<number>('n');

let owner: string;
let ownerId: string;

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
  return { id, cookie: cookieOf(await signIn(OWNER.password, { email })) };
}

async function create(name = 'Vendas', cookie = owner): Promise<string> {
  const response = await call('POST', URL, { cookie, body: { name } });
  expect(response.status).toBe(201);
  return mailboxCreatedSchema.parse(await response.json()).id;
}

const addAddress = (id: string, address: string, cookie = owner) =>
  call('POST', `${URL}/${id}/addresses`, { cookie, body: { address } });
const setStatus = (id: string, status: string, cookie = owner) =>
  call('PUT', `${URL}/${id}/status`, { cookie, body: { status } });
const member = (method: 'PUT' | 'DELETE', id: string, userId: string, cookie = owner) =>
  call(method, `${URL}/${id}/members/${userId}`, { cookie });

async function managed() {
  const response = await call('GET', URL, { cookie: owner });
  return managedMailboxListSchema.parse(await response.json()).mailboxes;
}
async function mine(cookie: string) {
  const response = await call('GET', '/api/mailboxes', { cookie });
  return mailboxListSchema.parse(await response.json()).mailboxes.map(({ name }) => name);
}
async function addMessage(mailboxId: string): Promise<string> {
  const id = newId();
  await run(
    `INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name, from_address,
       subject, snippet, text, size, received_at)
     VALUES (?, ?, ?, 'inbox', ?, '', 'joao@example.org', 'Oi', '', '', 1, 1)`,
    id,
    mailboxId,
    id,
    id,
  );
  return id;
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

describe('caixas e endereços', () => {
  it('cria, renomeia e põe endereços, em minúsculas e sem repetir', async () => {
    const id = await create();
    expect((await addAddress(id, ' Vendas@Example.com ')).status).toBe(200);
    const other = await create('Outra');
    const taken = await addAddress(other, 'vendas@example.com');
    expect([taken.status, await errorCode(taken)]).toEqual([409, 'address_taken']);
    const body = { name: 'Comercial' };
    expect((await call('PUT', `${URL}/${id}/name`, { cookie: owner, body })).status).toBe(204);
    expect((await managed())[0]).toEqual({
      id,
      name: 'Comercial',
      picture: null,
      addresses: ['vendas@example.com'],
      members: [],
      deletesAt: null,
    });

    const path = `${URL}/${id}/addresses/vendas%40example.com`;
    expect((await call('DELETE', path, { cookie: owner })).status).toBe(204);
    expect(await findMailboxByAddress(env.DB, 'vendas@example.com')).toBeUndefined();
    expect((await events()).map(([, kind]) => kind)).toEqual([
      'address_removed',
      'mailbox_renamed',
      'mailbox_created',
      'address_added',
      'mailbox_created',
    ]);
  });

  it.each(['sem-arroba', 'a+b@example.com', 'a@localhost', ''])('recusa %j', async (address) => {
    expect((await addAddress(await create(), address)).status).toBe(400);
  });

  it('o admin só usa domínio que a instalação já tem', async () => {
    const admin = await addPerson('Bia', 'admin');
    const id = await create('Vendas', admin.cookie);
    const refused = await addAddress(id, 'a@example.com', admin.cookie);
    expect([refused.status, await errorCode(refused)]).toEqual([403, 'domain_unknown']);
    expect((await addAddress(id, 'a@example.com')).status).toBe(200);
    expect((await addAddress(id, 'b@example.com', admin.cookie)).status).toBe(200);
  });
});

describe('quem acessa', () => {
  it('administrar não lê: só depois de se incluir, e isso fica registrado', async () => {
    const admin = await addPerson('Bia', 'admin');
    const id = await create();
    const message = await addMessage(id);
    const read = async (cookie: string) =>
      (await call('GET', `/api/threads/${message}`, { cookie })).status;
    for (const cookie of [owner, admin.cookie]) {
      expect(await read(cookie)).toBe(404);
      expect(await mine(cookie)).toEqual([]);
    }
    expect((await member('PUT', id, admin.id, admin.cookie)).status).toBe(204);
    expect(await read(admin.cookie)).toBe(200);
    expect(await read(owner)).toBe(404);
    expect((await events())[0]).toEqual(['Bia', 'member_added']);

    expect((await member('DELETE', id, admin.id)).status).toBe(204);
    expect(await read(admin.cookie)).toBe(404);
    expect((await events())[0]).toEqual(['Ana', 'member_removed']);
  });

  it('repetir não registra de novo, e conta desativada não entra', async () => {
    const id = await create();
    const rui = await addPerson('Rui', 'member');
    await member('PUT', id, rui.id);
    await member('PUT', id, rui.id);
    expect((await events()).filter(([, kind]) => kind === 'member_added')).toHaveLength(1);
    await run('UPDATE users SET disabled_at = 1 WHERE id = ?', rui.id);
    expect((await member('PUT', id, rui.id)).status).toBe(409);
    expect((await member('PUT', id, newId())).status).toBe(404);
  });
});

describe('exclusão', () => {
  it('fecha na hora para todos, recusa e-mail e volta inteira', async () => {
    const id = await create();
    await addAddress(id, 'vendas@example.com');
    await member('PUT', id, ownerId);
    const message = await addMessage(id);
    const signature = JSON.stringify([{ type: 'paragraph', content: [] }]);
    await run('UPDATE mailbox_members SET signature = ?', signature);

    expect((await setStatus(id, 'deleting')).status).toBe(204);
    expect(await mine(owner)).toEqual([]);
    expect((await call('GET', `/api/threads/${message}`, { cookie: owner })).status).toBe(404);
    expect(await findMailboxByAddress(env.DB, 'vendas@example.com')).toBeUndefined();
    const user = ownerId as Parameters<typeof findSendingMailbox>[1];
    expect(await findSendingMailbox(env.DB, user, 'vendas@example.com')).toBeUndefined();
    expect(await findSignature(env.DB, user, 'vendas@example.com')).toEqual([]);
    const body = { signature: [] };
    const path = `/api/mailboxes/${id}/signature`;
    expect((await call('PUT', path, { cookie: owner, body })).status).toBe(404);
    // Fechada, só dá para trazer de volta, e o endereço continua reservado.
    expect((await member('PUT', id, ownerId)).status).toBe(409);
    expect((await addAddress(await create('Outra'), 'vendas@example.com')).status).toBe(409);

    expect((await setStatus(id, 'active')).status).toBe(204);
    expect(await mine(owner)).toEqual(['Vendas']);
    expect((await call('GET', `/api/threads/${message}`, { cookie: owner })).status).toBe(200);
  });

  it('guarda o que já tinha sido aceito, sem avisar os aparelhos', async () => {
    const id = await create();
    await addAddress(id, 'vendas@example.com');
    await member('PUT', id, ownerId);
    await run(
      `INSERT INTO push_devices (session_id, endpoint, p256dh, auth, shows_content, locale)
       SELECT id, 'https://push.example.com/a', 'x', 'x', 1, 'pt-BR' FROM sessions`,
    );
    const mailbox = id as MailboxId;
    expect(await listDevices(env.DB, mailbox, Date.now())).toHaveLength(1);
    const delivery = await store(mail(), 'vendas@example.com');
    await setStatus(id, 'deleting');
    expect(await listDevices(env.DB, mailbox, Date.now())).toEqual([]);
    await process(delivery);
    expect(await count('SELECT count(*) n FROM messages')).toBe(1);
  });

  it('não fecha com mensagem por sair', async () => {
    const id = await create();
    const message = await addMessage(id);
    await run(
      "INSERT INTO outbox (message_id, user_id, status, send_at, changed_at) VALUES (?, ?, 'scheduled', 1, 1)",
      message,
      ownerId,
    );
    const refused = await setStatus(id, 'deleting');
    expect([refused.status, await errorCode(refused)]).toEqual([409, 'mailbox_has_scheduled']);
    await run("UPDATE outbox SET status = 'sent'");
    expect((await setStatus(id, 'deleting')).status).toBe(204);
  });

  it('só apaga depois do prazo, com os arquivos, e não toca nas outras caixas', async () => {
    const id = await create();
    const kept = await addMessage(await create('Outra'));
    const ids = await Promise.all(Array.from({ length: 205 }, () => addMessage(id)));
    const files = [ids[0], kept].flatMap((message) => [
      `inbound/${message ?? ''}.eml`,
      `messages/${message ?? ''}/body.html`,
      `messages/${message ?? ''}/attachments/0`,
    ]);
    await Promise.all(files.map((key) => env.RAW.put(key, 'x')));
    await setStatus(id, 'deleting');

    await removeExpiredMailboxes(env, Date.now() + 29 * DAY);
    expect(await count('SELECT count(*) n FROM messages')).toBe(206);

    // Uma caixa grande sai em mais de uma passada.
    await run('UPDATE mailboxes SET deletes_at = 1 WHERE id = ?', id);
    await removeExpiredMailboxes(env, Date.now());
    expect(await count('SELECT count(*) n FROM messages')).toBe(6);
    expect((await setStatus(id, 'active')).status).toBe(404);
    await removeExpiredMailboxes(env, Date.now());
    expect((await managed()).map(({ name }) => name)).toEqual(['Outra']);
    expect(await count('SELECT count(*) n FROM messages')).toBe(1);
    const left = await Promise.all(files.map(async (key) => (await env.RAW.head(key)) !== null));
    expect(left).toEqual([false, false, false, true, true, true]);
    expect((await events())[0]).toEqual(['Andoriko', 'mailbox_deleted']);
  });
});
