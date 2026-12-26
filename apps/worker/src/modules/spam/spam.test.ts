import { mailboxListSchema, threadSchema, type Message, type MessageId } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive, type MailFields } from '../../../test/mail';
import { newId } from '../../ids';

const OWN = newId();
const OTHER = newId();
const PASS = 'Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass';
const FAIL = 'Authentication-Results: mx.cloudflare.net; spf=fail; dkim=none; dmarc=fail';
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let cookie: string;
let count = 0;

/** Recebe uma mensagem de `from`, com o resultado da conferência escolhido. */
function arrive(from: string, checks: string, fields: MailFields = {}, recipient?: string) {
  count += 1;
  const raw = mail({ id: `m${count.toString()}@example.org`, ...fields, extra: [checks] });
  return receive(raw.replace(/^From: .*$/m, `From: ${from}`), recipient);
}

async function read(id: MessageId): Promise<Message> {
  const threadId = await env.DB.prepare('SELECT thread_id FROM messages WHERE id = ?')
    .bind(id)
    .first<string>('thread_id');
  const response = await call('GET', `/api/threads/${threadId ?? ''}`, { cookie });
  const found = threadSchema.parse(await response.json()).messages.find((one) => one.id === id);
  if (found === undefined) throw new Error('Mensagem não encontrada');
  return found;
}

const move = (messageIds: MessageId[], folder: string, as = cookie) =>
  call('POST', '/api/messages/changes', {
    cookie: as,
    body: { change: { folder }, target: { messageIds } },
  });
const setLevel = (level: string, as?: string, id = OWN) =>
  call('PUT', `/api/mailboxes/${id}/spam-level`, { cookie: as, body: { level } });
const lessons = async () =>
  (await env.DB.prepare('SELECT verdict, sender FROM spam_lessons ORDER BY message_id').all())
    .results;

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  for (const [id, address] of [
    [OWN, 'contato@example.com'],
    [OTHER, 'outra@example.com'],
  ] as const) {
    await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, 1)', id, address);
    await run('INSERT INTO addresses VALUES (?, ?)', address, id);
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users', id);
  }
});

describe('spam', () => {
  it('uma mensagem comum entra na caixa, e uma forjada vai para o spam com o motivo', async () => {
    const good = await read(await arrive('Bia <bia@example.org>', PASS));
    expect([good.folder, good.spamReasons]).toEqual(['inbox', []]);
    const forged = await read(await arrive('Ana <outra@example.com>', FAIL));
    expect([forged.folder, forged.spamReasons]).toEqual(['spam', ['own_address', 'failed_check']]);
    const response = await call('GET', '/api/mailboxes', { cookie });
    const { mailboxes } = mailboxListSchema.parse(await response.json());
    expect(mailboxes[0]?.unread).toEqual({ inbox: 1, spam: 1 });
  });

  it('aprende o remetente com a pessoa, só naquela caixa, e desaprende', async () => {
    const first = await arrive('x@example.org', PASS);
    await move([first], 'spam');
    // O spam pode ser apagado, e o ensinamento fica.
    await run('DELETE FROM messages');
    const second = await arrive('x@example.org', PASS);
    expect(await read(second)).toMatchObject({ folder: 'spam', spamReasons: ['sender'] });
    expect((await read(await arrive('x@example.org', PASS, {}, 'outra@example.com'))).folder).toBe(
      'inbox',
    );
    await move([second], 'inbox');
    expect((await read(await arrive('x@example.org', PASS))).folder).toBe('inbox');
  });

  it('quem já recebeu uma mensagem da caixa é conhecido, mas só se verificado', async () => {
    await setLevel('high', cookie);
    const reply = { extra: [], subject: 'Re' };
    const from = 'Caio <caio@example.org>';
    expect((await read(await arrive(from, FAIL, reply))).folder).toBe('spam');
    const sent = await arrive('contato@example.com', PASS);
    await run("UPDATE messages SET folder = 'sent' WHERE id = ?", sent);
    await run(
      "INSERT INTO message_recipients VALUES (?, 9, 'to', '', 'caio@example.org', NULL, NULL)",
      sent,
    );
    expect((await read(await arrive(from, PASS, reply))).folder).toBe('inbox');
    expect((await read(await arrive(from, FAIL, reply))).folder).toBe('spam');
  });

  it('lixeira não ensina, arquivar só ensina as palavras, e as próprias não contam', async () => {
    const [a, b, c] = [
      await arrive('a@example.org', PASS),
      await arrive('b@example.org', PASS),
      await arrive('c@example.org', PASS),
    ];
    await move([a], 'trash');
    await move([a], 'inbox');
    expect(await lessons()).toEqual([]);
    await move([b], 'archive');
    await run(
      "INSERT INTO outbox (message_id, status, send_at, changed_at) VALUES (?, 'sent', 1, 1)",
      c,
    );
    await move([c], 'spam');
    expect(await lessons()).toEqual([{ verdict: 'kept', sender: 'b@example.org' }]);
    // Um "não é spam" continua valendo depois de arquivar.
    await move([b], 'spam');
    await move([b], 'inbox');
    await move([b], 'archive');
    expect(await lessons()).toEqual([{ verdict: 'ham', sender: 'b@example.org' }]);
  });

  it('aprende as palavras, sem guardar o texto', async () => {
    const offer = 'ganhe dinheiro rapido clicando neste premio imperdivel agora';
    const work = 'segue a pauta da reuniao do projeto para revisar amanha cedo';
    for (let n = 0; n < 5; n += 1) {
      const name = n.toString();
      await move([await arrive(`s${name}@example.org`, PASS, { body: offer })], 'spam');
      await move([await arrive(`k${name}@example.org`, PASS, { body: work })], 'archive');
    }
    const words = await env.DB.prepare('SELECT group_concat(words) w FROM spam_lessons').first('w');
    expect(words).not.toMatch(/dinheiro|reuniao/);
    const none = 'X-Nada: x';
    expect(await read(await arrive('n@example.net', none, { body: offer }))).toMatchObject({
      folder: 'spam',
      spamReasons: ['words', 'unverified'],
    });
    expect((await read(await arrive('n@example.net', none, { body: work }))).folder).toBe('inbox');
  });

  it('desligado, nada vai sozinho', async () => {
    expect((await setLevel('off', cookie)).status).toBe(204);
    expect((await read(await arrive('Ana <outra@example.com>', FAIL))).folder).toBe('inbox');
  });

  it('só quem acessa a caixa muda o nível, e a mudança fica registrada uma vez', async () => {
    await run(
      `INSERT INTO users (id, name, email, password_hash, role, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 'owner', 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    expect((await setLevel('low')).status).toBe(401);
    expect((await setLevel('low', other)).status).toBe(404);
    expect((await setLevel('max', cookie)).status).toBe(400);
    const id = await arrive('x@example.org', PASS);
    await move([id], 'spam', other);
    expect(await lessons()).toEqual([]);
    await setLevel('low', cookie);
    await setLevel('low', cookie);
    const { results } = await env.DB.prepare(
      "SELECT event FROM audit_log WHERE event LIKE '%spam%'",
    ).all();
    expect(results).toEqual([
      {
        event:
          '{"kind":"mailbox_spam_level_changed","mailbox":"contato@example.com","level":"low"}',
      },
    ]);
  });
});
