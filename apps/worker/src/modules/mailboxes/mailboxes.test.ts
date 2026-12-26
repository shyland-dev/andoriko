import { mailboxListSchema, type WrittenBody } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { newId } from '../../ids';

const SIGNATURE: WrittenBody = [{ type: 'paragraph', content: [{ type: 'text', text: 'Ana' }] }];

let cookie: string;
let own: string;
let foreign: string;

const save = (mailbox: string, signature: unknown, as: string | undefined = cookie) =>
  call('PUT', `/api/mailboxes/${mailbox}/signature`, { cookie: as, body: { signature } });

async function list() {
  const response = await call('GET', '/api/mailboxes', { cookie });
  return mailboxListSchema.parse(await response.json()).mailboxes;
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  own = newId();
  foreign = newId();
  const other = newId();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, name, email, password_hash, created_at)
      SELECT ?, 'Bia', 'bia@example.com', password_hash, 0 FROM users`,
    ).bind(other),
    env.DB.prepare(
      "INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Minha', 0), (?, 'Alheia', 0)",
    ).bind(own, foreign),
    env.DB.prepare(
      'INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users',
    ).bind(own),
    env.DB.prepare('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)').bind(
      foreign,
      other,
    ),
  ]);
});

describe('assinatura', () => {
  it('é de cada pessoa, mesmo em uma caixa compartilhada', async () => {
    expect(await list()).toMatchObject([{ id: own, signature: [] }]);
    expect((await save(own, SIGNATURE)).status).toBe(204);
    expect(await list()).toMatchObject([{ id: own, signature: SIGNATURE }]);
    const { results } = await env.DB.prepare(
      "SELECT signature FROM mailbox_members WHERE signature <> '[]'",
    ).all();
    expect(results).toHaveLength(1);
    expect((await save(own, [])).status).toBe(204);
    expect(await list()).toMatchObject([{ signature: [] }]);
  });

  it('não muda sem sessão nem em uma caixa alheia', async () => {
    expect((await call('PUT', `/api/mailboxes/${own}/signature`)).status).toBe(401);
    expect((await save(foreign, SIGNATURE)).status).toBe(404);
    expect((await save(newId(), SIGNATURE)).status).toBe(404);
    expect((await save('x', SIGNATURE)).status).toBe(404);
  });

  it('recusa imagem, texto longo demais e o que está fora da lista fechada', async () => {
    const image = {
      type: 'image',
      attrs: { attachmentId: newId(), alt: '', width: 10 },
    };
    const long = { type: 'text', text: 'a'.repeat(5_000) };
    for (const inline of [image, long, { type: 'html', html: '<b>' }]) {
      const response = await save(own, [{ type: 'paragraph', content: [inline] }]);
      expect(response.status).toBe(400);
    }
  });
});
