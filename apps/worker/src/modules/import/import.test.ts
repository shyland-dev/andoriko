import { threadSchema, type ThreadId } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  ORIGIN,
  OWNER,
  resetDatabase,
  SETUP,
  signIn,
} from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { exports } from 'cloudflare:workers';
import { newId } from '../../ids';
import { recoverDeliveries } from '../inbound/recover-deliveries';
import { readLabels } from './read-labels';

const OWN = newId();
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let cookie: string;

const send = (raw: string, { folder = 'archive', as = cookie, id = OWN } = {}) =>
  exports.default.fetch(`${ORIGIN}/api/mailboxes/${id}/messages?folder=${folder}`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: as, 'Content-Type': 'message/rfc822' },
    body: raw,
  });

async function outcomeOf(raw: string, folder?: string): Promise<string> {
  const response = await send(raw, folder === undefined ? {} : { folder });
  expect(response.status).toBe(200);
  return (await response.json<{ outcome: string }>()).outcome;
}

const labelled = (labels: string, subject: string) =>
  mail({ id: `${subject}@example.org`, subject, extra: [`X-Gmail-Labels: ${labels}`] });

const stored = async () =>
  (
    await env.DB.prepare(
      'SELECT subject, folder, is_read, is_starred FROM messages ORDER BY seq',
    ).all()
  ).results;

beforeEach(async () => {
  await resetDatabase();
  const { objects } = await env.RAW.list();
  if (objects.length > 0) await env.RAW.delete(objects.map(({ key }) => key));
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Contato', 1)", OWN);
  await run("INSERT INTO addresses VALUES ('contato@example.com', ?)", OWN);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users', OWN);
});

describe('importar', () => {
  it('guarda a pasta, a leitura e a estrela do Takeout, nos dois idiomas', async () => {
    const encoded = `=?UTF-8?Q?Caixa_de_entrada,N=C3=A3o_lidas,Com_estrela?=`;
    for (const [labels, subject] of [
      ['Inbox,Opened,Trabalho', 'a'],
      [encoded, 'b'],
      ['Sent,Opened', 'c'],
      ['Lixeira,Aberto', 'd'],
      ['Spam,Unread', 'e'],
      ['Archived,Opened,\r\n Starred', 'f'],
      ['Importante', 'g'],
    ] as const) {
      expect(await outcomeOf(labelled(labels, subject), 'inbox')).toBe('imported');
    }
    expect(await stored()).toEqual([
      { subject: 'a', folder: 'inbox', is_read: 1, is_starred: 0 },
      { subject: 'b', folder: 'inbox', is_read: 0, is_starred: 1 },
      { subject: 'c', folder: 'sent', is_read: 1, is_starred: 0 },
      { subject: 'd', folder: 'trash', is_read: 1, is_starred: 0 },
      { subject: 'e', folder: 'spam', is_read: 0, is_starred: 0 },
      { subject: 'f', folder: 'archive', is_read: 1, is_starred: 1 },
      { subject: 'g', folder: 'archive', is_read: 1, is_starred: 0 },
    ]);
  });

  it('sem marcadores, usa a pasta pedida, e a dos enviados para o que saiu da caixa', async () => {
    await outcomeOf(mail({ id: 'a@example.org', subject: 'a' }), 'inbox');
    await outcomeOf(mail({ id: 'b@example.org', subject: 'b' }));
    const own = mail({ id: 'c@example.com', subject: 'c' }).replace(
      /^From: .*$/m,
      'From: Contato <Contato@Example.com>',
    );
    await outcomeOf(own);
    expect((await stored()).map(({ folder }) => folder)).toEqual(['inbox', 'archive', 'sent']);
  });

  it('usa a data da mensagem, entra na conversa e na busca, e abre com o original', async () => {
    await outcomeOf(mail({ id: 'a@example.org', subject: 'Proposta', body: 'abacaxi' }));
    await outcomeOf(
      mail({ id: 'b@example.org', refs: '<a@example.org>', subject: 'Re: Proposta' }),
    );
    const { results } = await env.DB.prepare(
      'SELECT id, thread_id, received_at FROM messages ORDER BY seq',
    ).all<{ id: string; thread_id: ThreadId; received_at: number }>();
    const [first, second] = results;
    expect(first?.received_at).toBe(Date.UTC(2026, 11, 24, 15));
    expect(second?.thread_id).toBe(first?.thread_id);
    const thread = await call('GET', `/api/threads/${first?.thread_id ?? ''}`, { cookie });
    expect(threadSchema.parse(await thread.json()).messages).toHaveLength(2);
    const original = await call('GET', `/api/messages/${first?.id ?? ''}/original`, { cookie });
    expect(await original.text()).toContain('abacaxi');
    const body = { text: 'abacaxi', timeZone: 'America/Sao_Paulo', view: 'all' };
    const found = await call('POST', '/api/messages/search', { cookie, body });
    expect(await found.text()).toContain('Proposta');
  });

  it('repetir não duplica, nem o que já tinha chegado por e-mail', async () => {
    const received = mail({ id: 'a@example.org', subject: 'Um' });
    await receive(received);
    expect(await outcomeOf(received)).toBe('duplicate');
    const anonymous = mail({ subject: 'Sem id' });
    expect(await outcomeOf(anonymous)).toBe('imported');
    expect(await outcomeOf(anonymous)).toBe('duplicate');
    const same = mail({ subject: 'Ao mesmo tempo' });
    const both = await Promise.all([outcomeOf(same), outcomeOf(same)]);
    expect(both.sort()).toEqual(['duplicate', 'imported']);
    expect(await stored()).toHaveLength(3);
    // Nada sobra do que não entrou.
    expect((await env.RAW.list({ prefix: 'inbound/' })).objects).toHaveLength(3);
    expect(await env.DB.prepare('SELECT count(*) n FROM inbound_deliveries').first('n')).toBe(3);
  });

  it('rascunhos ficam de fora, e o que não é e-mail é recusado', async () => {
    expect(await outcomeOf(labelled('Rascunhos', 'a'))).toBe('draft');
    expect(await outcomeOf(labelled('Drafts,Opened', 'b'))).toBe('draft');
    const response = await send('');
    expect([response.status, await errorCode(response)]).toEqual([422, 'message_unreadable']);
    expect((await send(mail(), { folder: 'trash' })).status).toBe(400);
    expect(await stored()).toEqual([]);
    expect((await env.RAW.list()).objects).toEqual([]);
  });

  it('nunca aparece como verificada', async () => {
    const forged = mail({
      extra: ['Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass'],
    });
    await outcomeOf(forged);
    expect(await env.DB.prepare('SELECT spf, dkim, dmarc FROM messages').first()).toEqual({
      spf: 'none',
      dkim: 'none',
      dmarc: 'none',
    });
  });

  it('o cron não a entrega de novo, e ela não conta nas recebidas', async () => {
    await outcomeOf(mail());
    const sendBatch = vi.fn(() => Promise.resolve());
    const bindings = { ...env, INBOUND: { sendBatch } as unknown as typeof env.INBOUND };
    await recoverDeliveries(bindings, Date.now() + 60 * 60_000);
    expect(sendBatch).not.toHaveBeenCalled();
    expect(await env.DB.prepare('SELECT status FROM inbound_deliveries').first('status')).toBe(
      'imported',
    );
  });

  it('é só para quem acessa a caixa, e o começo fica registrado', async () => {
    await run(
      `INSERT INTO users (id, name, email, password_hash, role, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 'owner', 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    expect((await send(mail(), { as: '' })).status).toBe(401);
    expect((await send(mail(), { as: other })).status).toBe(404);
    expect((await send(mail(), { id: newId() })).status).toBe(404);
    const start = (as?: string) => call('POST', `/api/mailboxes/${OWN}/imports`, { cookie: as });
    expect((await start()).status).toBe(401);
    expect((await start(other)).status).toBe(404);
    expect((await start(cookie)).status).toBe(204);
    expect(await stored()).toEqual([]);
    const { results } = await env.DB.prepare(
      "SELECT actor_name, event FROM audit_log WHERE event LIKE '%import%'",
    ).all();
    expect(results).toEqual([
      { actor_name: 'Ana', event: '{"kind":"mailbox_import_started","mailbox":"Contato"}' },
    ]);
  });
});

describe('readLabels', () => {
  const read = (text: string) => readLabels(new TextEncoder().encode(text).buffer);

  it('só lê o primeiro cabeçalho, nunca o corpo', () => {
    expect(read('Subject: x\r\n\r\nX-Gmail-Labels: Trash')).toBeUndefined();
    expect(read('X-Gmail-Labels: Inbox\nX-Gmail-Labels: Trash\n\n')).toEqual(new Set(['inbox']));
  });
});
