import {
  activityPageSchema,
  managedMailboxListSchema,
  MAX_PICTURE_BYTES,
  pictureSavedSchema,
  sessionStateSchema,
  threadSchema,
  type Role,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { jpeg, sendPicture } from '../../../test/picture';
import { newId } from '../../ids';
import { removeExpiredMailboxes } from '../mailboxes/remove-expired-mailboxes';
import { removeExpiredPeople } from '../people/people.service';
import { removeExpiredMessages } from '../retention/remove-expired-messages';

const MINE = '/api/account/picture';
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let owner: string;
let ownerId: string;
let mailbox: string;
/** Caixa em que o dono lê o que os outros enviam. */
let inbox: string;

async function addPerson(name: string, role: Role = 'member') {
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

async function addMailbox(address: string, ...members: string[]): Promise<string> {
  const id = newId();
  await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, 1)', id, address);
  await run('INSERT INTO addresses VALUES (?, ?)', address, id);
  for (const member of members) {
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', id, member);
  }
  return id;
}

async function upload(path: string, cookie: string, body?: BodyInit): Promise<string> {
  const response = await sendPicture(path, cookie, body);
  expect(response.status).toBe(200);
  return pictureSavedSchema.parse(await response.json()).picture;
}

const open = (id: string, cookie?: string) => call('GET', `/api/pictures/${id}`, { cookie });
const ofMailbox = (id = mailbox) => `/api/managed-mailboxes/${id}/picture`;

async function myPicture(cookie = owner) {
  const state = sessionStateSchema.parse(
    await (await call('GET', '/api/session', { cookie })).json(),
  );
  return state.status === 'signed_in' ? state.user.picture : undefined;
}

/** O que o dono vê ao lado de uma mensagem recebida deste endereço. */
async function shownFor(from: string, dmarc = 'pass'): Promise<string | null | undefined> {
  const id = newId();
  await run(
    `INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name, from_address,
       subject, snippet, text, size, received_at, dmarc)
     VALUES (?, ?, ?, 'inbox', ?, '', ?, 'Oi', '', '', 1, 1, ?)`,
    id,
    inbox,
    id,
    id,
    from,
    dmarc,
  );
  const response = await call('GET', `/api/threads/${id}`, { cookie: owner });
  return threadSchema.parse(await response.json()).messages[0]?.senderPicture;
}

const storedKeys = async () =>
  (await env.RAW.list({ prefix: 'pictures/' })).objects.map(({ key }) => key);
const pictureKeys = (...ids: string[]) => ids.map((id) => `pictures/${id}`);

beforeEach(async () => {
  await resetDatabase();
  const keys = await storedKeys();
  if (keys.length > 0) await env.RAW.delete(keys);
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  ownerId = (await env.DB.prepare('SELECT id FROM users').first<string>('id')) ?? '';
  inbox = await addMailbox('ana@example.com', ownerId);
  mailbox = await addMailbox('vendas@example.com');
});

describe('foto da pessoa', () => {
  it('é guardada sem o local, e outra pessoa da instalação a abre', async () => {
    const id = await upload(MINE, owner, jpeg({ place: 'GPS -23.5, -46.6' }));
    expect(await myPicture()).toBe(id);

    const { cookie } = await addPerson('Rui');
    const response = await open(id, cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Cache-Control')).toMatch(/^private, .*immutable$/);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg());
  });

  it('só abre para quem entrou', async () => {
    const id = await upload(MINE, owner);
    expect((await open(id)).status).toBe(401);
    expect((await sendPicture(MINE, '')).status).toBe(401);
    expect((await call('DELETE', MINE)).status).toBe(401);
    expect(await myPicture()).toBe(id);
  });

  it('não abre outro arquivo do R2 nem uma foto que não existe', async () => {
    await env.RAW.put('inbound/segredo.eml', 'x');
    for (const id of [
      newId(),
      'x',
      '..%2Finbound%2Fsegredo.eml',
      encodeURIComponent('../inbound'),
    ]) {
      expect((await open(id, owner)).status).toBe(404);
    }
  });

  it('a trocada e a tirada saem do R2 na passada do cron', async () => {
    const first = await upload(MINE, owner);
    const second = await upload(MINE, owner);
    expect(await myPicture()).toBe(second);
    await removeExpiredMessages(env, Date.now());
    expect(await storedKeys()).toEqual(pictureKeys(second));
    expect((await open(first, owner)).status).toBe(404);

    for (let time = 0; time < 2; time += 1) {
      expect((await call('DELETE', MINE, { cookie: owner })).status).toBe(204);
    }
    expect(await myPicture()).toBeNull();
    await removeExpiredMessages(env, Date.now());
    expect(await storedKeys()).toEqual([]);
  });

  it('continua na conta ao mudar o nome', async () => {
    const id = await upload(MINE, owner);
    const body = { name: 'Ana Prado', email: OWNER.email };
    const response = await call('PUT', '/api/account/profile', { cookie: owner, body });
    expect(await response.json()).toMatchObject({ name: 'Ana Prado', picture: id });
  });

  it.each([
    ['que não é JPEG', () => '<svg onload="alert(1)"/>', 400, 'invalid_picture'],
    ['vazio', () => new Uint8Array(0), 400, 'invalid_picture'],
    ['maior que o lado permitido', () => jpeg({ side: 513 }), 400, 'invalid_picture'],
    ['pesado demais', () => new Uint8Array(MAX_PICTURE_BYTES + 1), 413, 'picture_too_large'],
  ])('recusa um arquivo %s sem mudar a atual', async (_case, body, status, code) => {
    const id = await upload(MINE, owner);
    const refused = await sendPicture(MINE, owner, body());
    expect([refused.status, await errorCode(refused)]).toEqual([status, code]);
    expect(await myPicture()).toBe(id);
    expect(await storedKeys()).toEqual(pictureKeys(id));
  });

  it('não deixa sobra no R2 se o banco falhar', async () => {
    await run(
      "CREATE TRIGGER falha BEFORE UPDATE OF picture ON users BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    try {
      expect((await sendPicture(MINE, owner)).status).toBe(500);
      expect(await storedKeys()).toEqual([]);
    } finally {
      await run('DROP TRIGGER falha');
    }
  });

  it('sai junto com a conta excluída', async () => {
    const rui = await addPerson('Rui');
    await upload(MINE, rui.cookie);
    const kept = await upload(MINE, owner);
    await run('UPDATE users SET disabled_at = 1, deletes_at = 1 WHERE id = ?', rui.id);
    await removeExpiredPeople(env, Date.now());
    await removeExpiredMessages(env, Date.now());
    expect(await storedKeys()).toEqual(pictureKeys(kept));
  });
});

describe('foto da caixa', () => {
  const managed = async () => {
    const response = await call('GET', '/api/managed-mailboxes', { cookie: owner });
    const { mailboxes } = managedMailboxListSchema.parse(await response.json());
    return mailboxes.find(({ id }) => id === mailbox)?.picture;
  };
  const events = async () => {
    const response = await call('GET', '/api/activities', { cookie: owner });
    return activityPageSchema
      .parse(await response.json())
      .activities.map(({ event }) => event.kind);
  };

  it('quem administra troca e tira, e isso fica nas atividades uma vez', async () => {
    const admin = await addPerson('Bia', 'admin');
    const id = await upload(ofMailbox(), admin.cookie);
    expect(await managed()).toBe(id);
    for (let time = 0; time < 2; time += 1) {
      expect((await call('DELETE', ofMailbox(), { cookie: admin.cookie })).status).toBe(204);
    }
    expect(await managed()).toBeNull();
    expect(await events()).toEqual(['mailbox_picture_removed', 'mailbox_picture_changed']);
  });

  it('é só de quem administra, com a identidade confirmada', async () => {
    const rui = await addPerson('Rui');
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', mailbox, rui.id);
    await run('UPDATE sessions SET verified_at = 0 WHERE user_id = ?', ownerId);
    for (const [cookie, status] of [
      ['', 401],
      [rui.cookie, 403],
      [owner, 403],
    ] as const) {
      expect((await sendPicture(ofMailbox(), cookie)).status).toBe(status);
      expect((await call('DELETE', ofMailbox(), { cookie })).status).toBe(status);
    }
    expect(await storedKeys()).toEqual([]);
    expect(await events()).toEqual([]);
  });

  it('não muda em uma caixa que não existe ou está em exclusão', async () => {
    expect((await sendPicture(ofMailbox(newId()), owner)).status).toBe(404);
    await run('UPDATE mailboxes SET deletes_at = ? WHERE id = ?', Date.now() + 1_000, mailbox);
    expect((await sendPicture(ofMailbox(), owner)).status).toBe(409);
    expect(await storedKeys()).toEqual([]);
  });

  it('sai junto com a caixa', async () => {
    await upload(ofMailbox(), owner);
    await run('UPDATE mailboxes SET deletes_at = 1 WHERE id = ?', mailbox);
    await removeExpiredMailboxes(env, Date.now());
    await removeExpiredMessages(env, Date.now());
    expect(await storedKeys()).toEqual([]);
  });
});

describe('na conversa', () => {
  it('mostra a foto de quem usa a caixa sozinho, e a da caixa vem antes', async () => {
    const rui = await addPerson('Rui');
    await addMailbox('rui@example.com', rui.id);
    expect(await shownFor('rui@example.com')).toBeNull();
    const own = await upload(MINE, rui.cookie);
    expect(await shownFor('Rui@Example.com')).toBe(own);

    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', mailbox, rui.id);
    const shared = await upload(ofMailbox(), owner);
    expect(await shownFor('vendas@example.com')).toBe(shared);
  });

  it('em uma caixa de várias pessoas, não escolhe a foto de nenhuma', async () => {
    const rui = await addPerson('Rui');
    await addMailbox('suporte@example.com', rui.id, ownerId);
    await upload(MINE, rui.cookie);
    expect(await shownFor('suporte@example.com')).toBeNull();
  });

  it('não mostra em remetente forjado, de fora ou só com o e-mail de entrar', async () => {
    const rui = await addPerson('Rui');
    await addMailbox('contato@example.com', rui.id);
    await upload(MINE, rui.cookie);
    expect(await shownFor('contato@example.com', 'fail')).toBeNull();
    expect(await shownFor('contato@example.com', 'none')).toBeNull();
    expect(await shownFor('joao@example.org')).toBeNull();
    // O e-mail da conta é a própria pessoa que escreve: não prova que o endereço é dela.
    expect(await shownFor('rui@example.com')).toBeNull();
  });

  it('mostra no que saiu daqui, que não passa por DMARC, e some com a caixa fechada', async () => {
    const id = await upload(MINE, owner);
    expect(await shownFor('ana@example.com', 'none')).toBeNull();
    const thread = await env.DB.prepare('SELECT id FROM messages').first<string>('id');
    await run(
      "INSERT INTO outbox (message_id, status, send_at, changed_at) VALUES (?, 'sent', 1, 1)",
      thread,
    );
    const read = async () => {
      const response = await call('GET', `/api/threads/${thread ?? ''}`, { cookie: owner });
      return threadSchema.parse(await response.json()).messages[0]?.senderPicture;
    };
    expect(await read()).toBe(id);

    await upload(ofMailbox(), owner);
    await run('UPDATE mailboxes SET deletes_at = ? WHERE id = ?', Date.now() + 1_000, mailbox);
    expect(await shownFor('vendas@example.com')).toBeNull();
  });
});
