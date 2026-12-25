import {
  mailboxListSchema,
  retentionPreviewSchema,
  type RetentionDays,
  type RetentionFolder,
  type TargetFolder,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { newId } from '../../ids';
import { removeExpiredMessages } from './remove-expired-messages';

const DAY = 24 * 60 * 60 * 1_000;
const OWN = newId();
const url = (path: string) => `/api/mailboxes/${OWN}/${path}`;

let cookie: string;

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

async function move(id: string, folder: TargetFolder) {
  const body = { change: { folder }, target: { messageIds: [id] } };
  expect((await call('POST', '/api/messages/changes', { cookie, body })).status).toBe(200);
}

/** Recebe uma mensagem com HTML e anexo e a põe na pasta há alguns dias. */
async function put(folder: TargetFolder, days: number): Promise<string> {
  const id = await receive(mail({ id: `${newId()}@a`, body: newId() }));
  await run('UPDATE messages SET has_html = 1 WHERE id = ?', id);
  await run("INSERT INTO attachments VALUES (?, 0, 'a.pdf', 'application/pdf', NULL, 0, 1)", id);
  await env.RAW.put(`messages/${id}/body.html`, 'x');
  await env.RAW.put(`messages/${id}/attachments/0`, 'x');
  if (folder !== 'inbox') await move(id, folder);
  await run('UPDATE messages SET moved_at = ? WHERE id = ?', Date.now() - days * DAY, id);
  return id;
}

const setRetention = async (folder: RetentionFolder, days: RetentionDays) => {
  const response = await call('PUT', url('retention'), { cookie, body: { folder, days } });
  expect(response.status).toBe(204);
};

async function preview(folder: RetentionFolder, days: RetentionDays) {
  const body = { folder, days };
  const response = await call('POST', url('retention-preview'), { cookie, body });
  return retentionPreviewSchema.parse(await response.json()).count;
}

async function left() {
  const { results } = await env.DB.prepare('SELECT id FROM messages ORDER BY seq').all();
  return results.map(({ id }) => id);
}
const filesOf = async (id: string) =>
  (await env.RAW.list()).objects.filter(({ key }) => key.includes(id)).length;
const movedAt = (id: string) =>
  env.DB.prepare('SELECT moved_at FROM messages WHERE id = ?').bind(id).first<number>('moved_at');

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Contato', 0)", OWN);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users', OWN);
  await run("INSERT INTO addresses VALUES ('contato@example.com', ?)", OWN);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('prazo da lixeira e do spam', () => {
  it('sem prazo escolhido, nada é apagado', async () => {
    const ids = [await put('trash', 900), await put('spam', 900)];
    await removeExpiredMessages(env, Date.now());
    expect(await left()).toEqual(ids);
  });

  it('apaga só o que passou do prazo da pasta, com todos os arquivos', async () => {
    const old = await put('trash', 31);
    const kept = [await put('trash', 29), await put('spam', 31), await put('inbox', 900)];
    expect(await filesOf(old)).toBe(3);
    expect([await preview('trash', 30), await preview('trash', null)]).toEqual([1, 0]);
    expect(await preview('trash', 7)).toBe(2);
    expect(await left()).toHaveLength(4);

    await setRetention('trash', 30);
    await removeExpiredMessages(env, Date.now());
    expect(await left()).toEqual(kept);
    expect(await filesOf(old)).toBe(0);
    for (const id of kept) expect(await filesOf(id)).toBe(3);
    const { results } = await env.DB.prepare('SELECT * FROM removed_files').all();
    expect(results).toEqual([]);
  });

  it('o prazo conta de quando a mensagem entrou na pasta', async () => {
    const id = await put('trash', 900);
    await setRetention('trash', 7);
    await move(id, 'inbox');
    await removeExpiredMessages(env, Date.now());
    await move(id, 'trash');
    expect(await movedAt(id)).toBeGreaterThan(Date.now() - 60_000);
    await removeExpiredMessages(env, Date.now());
    expect(await left()).toEqual([id]);
    await removeExpiredMessages(env, Date.now() + 8 * DAY);
    expect(await left()).toEqual([]);
  });

  it('a que já chega no spam também tem a hora', async () => {
    await run("INSERT INTO blocked_senders VALUES (?, 'example.org')", OWN);
    const id = await receive(mail());
    expect(await movedAt(id)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('se o R2 falhar, a próxima passada apaga os arquivos', async () => {
    const id = await put('spam', 8);
    await setRetention('spam', 7);
    vi.spyOn(env.RAW, 'delete').mockRejectedValueOnce(new Error('R2'));
    await expect(removeExpiredMessages(env, Date.now())).rejects.toThrow('R2');
    expect([await left(), await filesOf(id)]).toEqual([[], 3]);
    await removeExpiredMessages(env, Date.now());
    expect(await filesOf(id)).toBe(0);
  });

  it('não mexe em uma caixa em exclusão, que ainda pode voltar', async () => {
    const id = await put('trash', 31);
    await setRetention('trash', 7);
    await run('UPDATE mailboxes SET deletes_at = ?', Date.now() + DAY);
    await removeExpiredMessages(env, Date.now());
    expect(await left()).toEqual([id]);
  });

  it('quem não acessa a caixa não vê nem muda, e a mudança fica registrada uma vez', async () => {
    await run(
      `INSERT INTO users (id, name, email, password_hash, role, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 'owner', 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    const body = { folder: 'trash', days: 7 };
    for (const [method, path] of [
      ['POST', 'retention-preview'],
      ['PUT', 'retention'],
    ] as const) {
      expect((await call(method, url(path), { body })).status).toBe(401);
      expect((await call(method, url(path), { cookie: other, body })).status).toBe(404);
      const wrong = { folder: 'inbox', days: 7 };
      expect((await call(method, url(path), { cookie, body: wrong })).status).toBe(400);
      const short = { folder: 'trash', days: 1 };
      expect((await call(method, url(path), { cookie, body: short })).status).toBe(400);
    }
    await setRetention('spam', 30);
    await setRetention('spam', 30);
    const list = await call('GET', '/api/mailboxes', { cookie });
    const [mailbox] = mailboxListSchema.parse(await list.json()).mailboxes;
    expect(mailbox?.retention).toEqual({ trash: null, spam: 30 });
    const { results } = await env.DB.prepare(
      "SELECT event FROM audit_log WHERE event LIKE '%retention%'",
    ).all();
    expect(results).toEqual([
      {
        event: '{"kind":"mailbox_retention_changed","mailbox":"Contato","folder":"spam","days":30}',
      },
    ]);
  });
});
