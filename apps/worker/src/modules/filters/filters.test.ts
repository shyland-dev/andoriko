import {
  filterCreatedSchema,
  filterPreviewSchema,
  mailboxRulesSchema,
  messageChangeResultSchema,
  type FilterRequest,
  type MessageId,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, process, receive, store, type MailFields } from '../../../test/mail';
import { newId } from '../../ids';

const OWN = newId();
const OTHER = newId();
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let cookie: string;
let outsider: string;
let count = 0;

function arrive(from: string, fields: MailFields = {}, recipient?: string) {
  count += 1;
  const raw = mail({ id: `m${count.toString()}@example.org`, ...fields });
  return receive(raw.replace(/^From: .*$/m, `From: ${from}`), recipient);
}
const stateOf = (id: MessageId) =>
  env.DB.prepare('SELECT folder, is_read, is_starred, spam_reasons FROM messages WHERE id = ?')
    .bind(id)
    .first();

type Changes = Partial<FilterRequest['conditions'] & FilterRequest['actions']>;
function filterOf({ folder = null, isRead = false, isStarred = false, ...rest }: Changes) {
  const conditions = { from: [], to: [], subject: [], words: [], hasAttachment: false, ...rest };
  return { conditions, actions: { folder, isRead, isStarred } };
}
const url = (path: string, id = OWN) => `/api/mailboxes/${id}/${path}`;
const save = (changes: Changes, as = cookie, id = OWN) =>
  call('POST', url('filters', id), { cookie: as, body: filterOf(changes) });
const createdId = async (changes: Changes) =>
  filterCreatedSchema.parse(await (await save(changes)).json()).id;
const block = (sender: string, isBlocked = true, as = cookie) =>
  call('PUT', url('blocked-senders'), { cookie: as, body: { sender, isBlocked } });
const rules = async () =>
  mailboxRulesSchema.parse(await (await call('GET', url('rules'), { cookie })).json());
const preview = async (changes: Changes) => {
  const body = filterOf(changes);
  const response = await call('POST', url('filter-preview'), { cookie, body });
  return filterPreviewSchema.parse(await response.json());
};
const apply = async (filterId: string, change: object, as = cookie) => {
  const body = { change, target: { filterId } };
  const response = await call('POST', '/api/messages/changes', { cookie: as, body });
  return messageChangeResultSchema.parse(await response.json());
};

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
  await run(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     SELECT ?, 'Rui', 'rui@example.com', password_hash, 1 FROM users`,
    newId(),
  );
  outsider = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
});

describe('filtros', () => {
  it('muda só o que combina com todos os campos, na caixa dele', async () => {
    await save({
      from: ['loja.example.org', 'bia@example.org'],
      subject: ['promoção'],
      folder: 'archive',
      isRead: true,
    });
    const caught = await arrive('Loja <x@loja.example.org>', { subject: 'Nova PROMOCAO hoje' });
    expect(await stateOf(caught)).toMatchObject({ folder: 'archive', is_read: 1, is_starred: 0 });
    const other = { folder: 'inbox', is_read: 0, is_starred: 0 };
    expect(await stateOf(await arrive('x@loja.example.org'))).toMatchObject(other);
    const elsewhere = await arrive(
      'x@loja.example.org',
      { subject: 'promoção' },
      'outra@example.com',
    );
    expect(await stateOf(elsewhere)).toMatchObject(other);
  });

  it('procura no texto, em quem recebe e nos anexos, e junta o que os filtros pedem', async () => {
    await save({ words: ['nota fiscal'], isStarred: true });
    await save({ to: ['b@example.com'], isRead: true });
    await save({ words: ['nota fiscal'], folder: 'trash' });
    await save({ words: ['fiscal'], folder: 'archive' });
    // Um exclui e outro arquiva: fica o que não perde nada.
    expect(await stateOf(await arrive('x@example.org', { body: 'Segue a nota fiscal.' }))).toEqual({
      folder: 'archive',
      is_read: 1,
      is_starred: 1,
      spam_reasons: null,
    });
    await run('DELETE FROM filters');
    await save({ hasAttachment: true, isStarred: true });
    const extra = ['Content-Type: multipart/mixed; boundary=x'];
    const body = [
      '--x\r\nContent-Type: text/plain\r\n\r\nOi',
      '--x\r\nContent-Type: application/pdf; name=a.pdf\r\nContent-Disposition: attachment; filename=a.pdf\r\n\r\nx',
      '--x--',
    ].join('\r\n');
    expect(await stateOf(await arrive('x@example.org', { extra, body }))).toMatchObject({
      is_starred: 1,
    });
    expect(await stateOf(await arrive('x@example.org'))).toMatchObject({ is_starred: 0 });
  });

  it('o que a pessoa digita nunca vira comando da busca', async () => {
    const strange = ['") OR subject : ("a', 'a* NOT b', 'NEAR(a b)', "x'); --"];
    expect((await save({ subject: strange, folder: 'trash' })).status).toBe(201);
    expect((await stateOf(await arrive('x@example.org', { subject: 'comum' })))?.folder).toBe(
      'inbox',
    );
    expect(await preview({ subject: strange, folder: 'trash' })).toMatchObject({ matched: 0 });
  });

  it('não tira do spam, e repetir a entrega não refaz a mudança', async () => {
    await save({ from: ['x@example.org'], isStarred: true });
    await block('example.org');
    expect(await stateOf(await arrive('x@example.org'))).toMatchObject({
      folder: 'spam',
      is_starred: 0,
    });
    await block('example.org', false);
    const id = await store(mail().replace(/^From: .*$/m, 'From: x@example.org'));
    await process(id);
    await run('UPDATE messages SET is_starred = 0 WHERE id = ?', id);
    await process(id);
    expect(await stateOf(id as MessageId)).toMatchObject({ is_starred: 0 });
  });

  it('a prévia conta sem mudar, e aplicar muda o mesmo, com desfazer', async () => {
    const first = await arrive('Bia <bia@example.org>', { subject: 'Um' });
    const archived = await arrive('Bia <bia@example.org>', { subject: 'Dois' });
    await run("UPDATE messages SET folder = 'archive' WHERE id = ?", archived);
    const trashed = await arrive('Bia <bia@example.org>', { subject: 'Três' });
    await run("UPDATE messages SET folder = 'trash' WHERE id = ?", trashed);
    await arrive('caio@example.org');
    await arrive('Bia <bia@example.org>', {}, 'outra@example.com');
    const filter: Changes = { from: ['bia@example.org'], folder: 'archive' };
    const seen = await preview(filter);
    expect(seen).toMatchObject({ matched: 2, changed: 1 });
    expect(seen.examples.map(({ sender, subject }) => [sender, subject])).toEqual([
      ['Bia', 'Um'],
      ['Bia', 'Dois'],
    ]);
    expect(await stateOf(first)).toMatchObject({ folder: 'inbox' });

    const id = await createdId(filter);
    const { undo, hasMore } = await apply(id, { folder: 'archive' });
    expect([undo, hasMore]).toEqual([
      [{ change: { folder: 'inbox' }, target: { messageIds: [first] } }],
      false,
    ]);
    expect(await stateOf(first)).toMatchObject({ folder: 'archive' });
    // Ninguém olhou estas mensagens: elas não ensinam o filtro de spam.
    expect((await env.DB.prepare('SELECT * FROM spam_lessons').all()).results).toEqual([]);
  });

  it('edita, exclui e registra sem dizer o que o filtro procura', async () => {
    const id = await createdId({ from: ['segredo@example.org'], isRead: true });
    const body = filterOf({ subject: ['outro'], isStarred: true });
    expect((await call('PUT', url(`filters/${id}`), { cookie, body })).status).toBe(204);
    expect((await rules()).filters).toEqual([{ id, ...body }]);
    expect((await call('PUT', url(`filters/${newId()}`), { cookie, body })).status).toBe(404);
    // Pela outra caixa da mesma pessoa, ele não existe.
    expect((await call('PUT', url(`filters/${id}`, OTHER), { cookie, body })).status).toBe(404);
    await call('DELETE', url(`filters/${id}`, OTHER), { cookie });
    expect((await rules()).filters).toHaveLength(1);
    await call('DELETE', url(`filters/${id}`), { cookie });
    await call('DELETE', url(`filters/${id}`), { cookie });
    expect((await rules()).filters).toEqual([]);
    const { results } = await env.DB.prepare('SELECT event FROM audit_log ORDER BY id').all();
    expect(results.map(({ event }) => JSON.parse(event as string) as unknown)).toEqual(
      ['filter_saved', 'filter_saved', 'filter_removed'].map((kind) => ({
        kind,
        mailbox: 'contato@example.com',
      })),
    );
  });

  it('recusa o vazio, o que não faz nada e o que passa do limite', async () => {
    for (const changes of [{ folder: 'trash' }, { from: ['a'] }, { from: ['--'], isRead: true }]) {
      expect((await save(changes as Changes)).status).toBe(400);
    }
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50)
       INSERT INTO filters SELECT 'f' || i, ?, '{}', '{}' FROM n`,
      OWN,
    );
    const full = await save({ from: ['a'], isRead: true });
    expect([full.status, await errorCode(full)]).toEqual([409, 'limit_reached']);
  });
});

describe('bloqueio', () => {
  it('um domínio alcança os subdomínios, e o motivo aparece mesmo com o filtro desligado', async () => {
    await call('PUT', url('spam-level'), { cookie, body: { level: 'off' } });
    expect((await block(' Example.ORG ')).status).toBe(204);
    expect((await rules()).blockedSenders).toEqual(['example.org']);
    for (const [from, folder] of [
      ['x@example.org', 'spam'],
      ['x@news.example.org', 'spam'],
      ['x@otherexample.org', 'inbox'],
      ['x@example.org.example.net', 'inbox'],
    ] as const) {
      expect(await stateOf(await arrive(from)), from).toMatchObject({
        folder,
        spam_reasons: folder === 'spam' ? '["blocked"]' : null,
      });
    }
    await block('example.org', false);
    expect(await stateOf(await arrive('x@example.org'))).toMatchObject({ folder: 'inbox' });
  });

  it('um endereço alcança só ele, só naquela caixa, e repetir não registra de novo', async () => {
    await block('x@example.org');
    await block('x@example.org');
    expect(await stateOf(await arrive('X@Example.org'))).toMatchObject({ folder: 'spam' });
    expect(await stateOf(await arrive('y@example.org'))).toMatchObject({ folder: 'inbox' });
    const elsewhere = await arrive('x@example.org', {}, 'outra@example.com');
    expect(await stateOf(elsewhere)).toMatchObject({ folder: 'inbox' });
    const { results } = await env.DB.prepare('SELECT event FROM audit_log').all();
    expect(results).toEqual([
      { event: '{"kind":"sender_blocked","mailbox":"contato@example.com"}' },
    ]);
  });

  it('recusa o que não é endereço nem domínio, e o que passa do limite', async () => {
    for (const sender of ['com', '@example.org', 'a b@example.org', 'x@', '']) {
      expect((await block(sender)).status, sender).toBe(400);
    }
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
       INSERT INTO blocked_senders SELECT ?, 'd' || i || '.example' FROM n`,
      OWN,
    );
    expect((await block('x@example.org')).status).toBe(409);
    expect((await block('d1.example')).status).toBe(204);
  });
});

it('quem não acessa a caixa não vê, não muda e não aplica nada', async () => {
  const id = await createdId({ from: ['x@example.org'], folder: 'trash' });
  await run('DELETE FROM filters');
  const message = await arrive('x@example.org');
  await run(
    'INSERT INTO filters VALUES (?, ?, ?, ?)',
    id,
    OWN,
    ...Object.values(filterOf({ from: ['x@example.org'], folder: 'trash' })).map((value) =>
      JSON.stringify(value),
    ),
  );
  const body = filterOf({ from: ['a'], isRead: true });
  for (const [method, path, sent] of [
    ['GET', 'rules', undefined],
    ['POST', 'filter-preview', body],
    ['POST', 'filters', body],
    ['PUT', `filters/${id}`, body],
    ['DELETE', `filters/${id}`, undefined],
    ['PUT', 'blocked-senders', { sender: 'x@example.org', isBlocked: true }],
  ] as const) {
    expect((await call(method, url(path), { body: sent })).status, path).toBe(401);
    expect((await call(method, url(path), { cookie: outsider, body: sent })).status, path).toBe(
      404,
    );
  }
  expect((await apply(id, { folder: 'trash' }, outsider)).undo).toEqual([]);
  expect((await stateOf(message))?.folder).toBe('inbox');
  const { filters, blockedSenders } = await rules();
  expect([filters.map((filter) => filter.id), blockedSenders]).toEqual([[id], []]);
});
