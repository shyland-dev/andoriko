import { correspondentListSchema } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { newId } from '../../ids';

let cookie: string;
let userId: string;
let own: string;
let time = 0;

interface Sent {
  folder?: string;
  mailbox?: string;
  from?: [string, string];
  /** Só nas enviadas. */
  to?: [kind: string, name: string, address: string][];
  sender?: string | null;
}

const run = (query: string, ...values: unknown[]) =>
  env.DB.prepare(query)
    .bind(...values)
    .run();

async function add({ folder = 'inbox', mailbox = own, from, to, sender = userId }: Sent) {
  const id = newId();
  const [name, address] = from ?? ['Ana', 'ana@example.com'];
  time += 1;
  await run(
    `INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name, from_address,
      subject, snippet, text, size, received_at, has_html, is_truncated, is_unreadable, is_read,
      is_starred, spf, dkim, dmarc)
    VALUES (?, ?, ?, ?, ?, ?, ?, '', '', '', 1, ?, 0, 0, 0, 0, 0, 'none', 'none', 'none')`,
    id,
    mailbox,
    id,
    folder,
    id,
    name,
    address,
    time,
  );
  if (to === undefined) return;
  await run(
    "INSERT INTO outbox (message_id, user_id, status, send_at, changed_at) VALUES (?, ?, 'sent', 0, 0)",
    id,
    sender,
  );
  for (const [position, person] of to.entries()) {
    await run(
      'INSERT INTO message_recipients (message_id, position, kind, name, address) VALUES (?, ?, ?, ?, ?)',
      id,
      position,
      ...person,
    );
  }
}

async function list() {
  const response = await call('GET', '/api/correspondents', { cookie });
  expect(response.status).toBe(200);
  return correspondentListSchema.parse(await response.json()).correspondents;
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  userId = (await env.DB.prepare('SELECT id FROM users').first<string>('id')) ?? '';
  own = newId();
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Minha', 0)", own);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', own, userId);
});

describe('pessoas com quem se conversa', () => {
  it('quem mais recebe vem antes, sem repetir e com o último nome conhecido', async () => {
    await add({ from: ['Rafael', 'rafael@example.org'] });
    await add({ from: ['Rafael', 'rafael@example.org'] });
    await add({ from: ['bia@example.org', 'bia@example.org'] });
    await add({ from: ['Bia  Souza', 'BIA@example.org'], folder: 'archive' });
    await add({ folder: 'sent', to: [['to', '', 'bia@example.org']] });
    expect(await list()).toEqual([
      { name: 'Bia Souza', address: 'BIA@example.org' },
      { name: 'Rafael', address: 'rafael@example.org' },
    ]);
  });

  it('não usa caixa alheia, spam, lixeira nem endereço que não recebe resposta', async () => {
    const foreign = newId();
    await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Alheia', 0)", foreign);
    await add({ mailbox: foreign, from: ['Segredo', 'segredo@example.org'] });
    await add({ mailbox: foreign, folder: 'sent', to: [['to', '', 'alheio@example.org']] });
    await add({ folder: 'spam', from: ['Golpe', 'golpe@example.org'] });
    await add({ folder: 'trash', from: ['Lixo', 'lixo@example.org'] });
    await add({ from: ['Loja', 'no-reply@example.org'] });
    await add({ from: ['Quebrado', 'sem-dominio'] });
    expect(await list()).toEqual([]);
    expect((await call('GET', '/api/correspondents')).status).toBe(401);
  });

  it('a cópia oculta de outra pessoa da caixa não aparece', async () => {
    await add({ folder: 'sent', to: [['bcc', '', 'minha-oculta@example.org']] });
    await add({ folder: 'sent', sender: null, to: [['bcc', '', 'oculta@example.org']] });
    expect(await list()).toEqual([{ name: '', address: 'minha-oculta@example.org' }]);
  });
});
