import { CLIENT_HEADER, LIVE_CHANGED, LIVE_PING, LIVE_PONG } from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, ORIGIN, resetDatabase, SETUP } from '../../../test/api';
import { mail, process, receive, store } from '../../../test/mail';
import { newId } from '../../ids';

const OWN = newId();
const FOREIGN = newId();
const FOREIGN_ADDRESS = 'alheia@example.com';

let cookie: string;
let sockets: WebSocket[];

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

function request(client: string, headers: Record<string, string> = {}): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/live?client=${client}`, {
    headers: { Upgrade: 'websocket', Origin: ORIGIN, Cookie: cookie, ...headers },
  });
}

/** Abre uma aba e guarda o que ela recebe. */
async function open(client: string = crypto.randomUUID()) {
  const response = await request(client);
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  if (!socket) throw new Error('Sem WebSocket');
  const received: unknown[] = [];
  socket.addEventListener('message', ({ data }) => {
    received.push(data);
  });
  socket.accept();
  sockets.push(socket);
  /** Um `ping` depois do aviso garante que o que tinha de chegar já chegou. */
  const settle = async () => {
    const pongs = received.filter((data) => data === LIVE_PONG).length;
    socket.send(LIVE_PING);
    await vi.waitFor(() => {
      expect(received.filter((data) => data === LIVE_PONG)).toHaveLength(pongs + 1);
    });
    return received.filter((data) => data !== LIVE_PONG);
  };
  return { client, received, settle };
}

beforeEach(async () => {
  sockets = [];
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  const owner = await env.DB.prepare('SELECT id FROM users').first<string>('id');
  const now = Date.now();
  await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, ?)', OWN, 'Minha', now);
  await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, ?)', FOREIGN, 'Outra', now);
  await run('INSERT INTO addresses VALUES (?, ?)', 'contato@example.com', OWN);
  await run('INSERT INTO addresses VALUES (?, ?)', FOREIGN_ADDRESS, FOREIGN);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', OWN, owner);
});

afterEach(() => {
  sockets.forEach((socket) => {
    socket.close();
  });
});

describe('tempo real', () => {
  it('recusa quem não entrou, outro site e o que não é WebSocket', async () => {
    const client = crypto.randomUUID();
    expect((await request(client, { Cookie: '' })).status).toBe(401);
    const foreign = await request(client, { Origin: 'https://evil.example' });
    expect(foreign.status).toBe(403);
    expect(await errorCode(foreign)).toBe('origin_not_allowed');
    expect((await call('GET', '/api/live', { cookie })).status).toBe(426);
  });

  it('avisa da mensagem nova, sem conteúdo', async () => {
    const tab = await open();
    await receive(mail({ subject: 'Segredo' }));
    await vi.waitFor(() => {
      expect(tab.received).toEqual([LIVE_CHANGED]);
    });
  });

  it('não avisa da mensagem de uma caixa alheia', async () => {
    const tab = await open();
    await receive(mail({ subject: 'Alheia' }), FOREIGN_ADDRESS);
    expect(await tab.settle()).toEqual([]);
  });

  it('avisa as outras abas de uma mudança, e não a que mudou', async () => {
    await receive(mail({ subject: 'Uma' }));
    const [author, other] = [await open(), await open()];
    const id = await env.DB.prepare('SELECT id FROM messages').first<string>('id');
    const change = () =>
      exports.default.fetch(`${ORIGIN}/api/messages/changes`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: cookie, [CLIENT_HEADER]: author.client },
        body: JSON.stringify({ change: { isRead: true }, target: { messageIds: [id] } }),
      });
    expect((await change()).status).toBe(200);
    await vi.waitFor(() => {
      expect(other.received).toEqual([LIVE_CHANGED]);
    });
    expect(await author.settle()).toEqual([]);

    // Nada mudou desta vez.
    await change();
    expect(await other.settle()).toEqual([LIVE_CHANGED]);
  });

  it('entrega a mensagem mesmo se o aviso falhar', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const LIVE = {
      getByName: () => {
        throw new Error('fora do ar');
      },
    } as unknown as typeof env.LIVE;
    await process(await store(mail({ subject: 'Chega' })), { ...env, LIVE });
    expect(await env.DB.prepare('SELECT count(*) AS n FROM messages').first('n')).toBe(1);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
