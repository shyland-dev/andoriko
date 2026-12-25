import { LIVE_HIDDEN, LIVE_PING, LIVE_PONG, LIVE_VISIBLE } from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, ORIGIN, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { loadConfig } from '../../config';
import { fromBase64Url, toBase64Url } from '../../crypto/encoding';
import { newId } from '../../ids';
import { encryptPush } from './encrypt-push';
import { notifyBackupFailure } from './push.service';

/** Exemplo da seção 5 da RFC 8291. */
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  sender: {
    d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    point:
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  },
  receiver:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const P256 = { name: 'ECDH', namedCurve: 'P-256' };
const HOST = 'https://fcm.googleapis.com/fcm/send/';

/** Um navegador inscrito, que abre os avisos com a própria chave. */
async function createBrowser(name: string) {
  const keys = (await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair;
  const point = new Uint8Array(
    (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const hkdf = async (secret: ArrayBuffer, salt: Uint8Array, info: Uint8Array, size: number) => {
    const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, size * 8);
  };
  return {
    device: {
      endpoint: `${HOST}${name}`,
      p256dh: toBase64Url(point),
      auth: toBase64Url(auth),
      showsContent: true,
      locale: 'pt-BR',
    },
    open: async (body: Uint8Array) => {
      const text = (value: string) => new TextEncoder().encode(value);
      const [salt, sender] = [body.slice(0, 16), body.slice(21, 86)];
      const publicKey = await crypto.subtle.importKey('raw', sender, P256, false, []);
      const algorithm = {
        name: 'ECDH',
        public: publicKey,
      } as unknown as SubtleCryptoDeriveKeyAlgorithm;
      const shared = await crypto.subtle.deriveBits(algorithm, keys.privateKey, 256);
      const info = new Uint8Array([...text('WebPush: info\0'), ...point, ...sender]);
      const secret = await hkdf(shared, auth, info, 32);
      const content = await hkdf(secret, salt, text('Content-Encoding: aes128gcm\0'), 16);
      const iv = await hkdf(secret, salt, text('Content-Encoding: nonce\0'), 12);
      const key = await crypto.subtle.importKey('raw', content, 'AES-GCM', false, ['decrypt']);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body.slice(86));
      return JSON.parse(new TextDecoder().decode(plain).slice(0, -1)) as {
        notification: { title: string; body?: string; data: unknown };
      };
    },
  };
}

interface SentPush {
  url: string;
  headers: Headers;
  body: Uint8Array;
}

let cookie: string;
let sent: SentPush[];
let status: number;

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();
const devices = async () =>
  (await env.DB.prepare('SELECT endpoint FROM push_devices').all<{ endpoint: string }>()).results
    .map(({ endpoint }) => endpoint.slice(HOST.length))
    .sort();
const save = (device: unknown, session = cookie) =>
  call('PUT', '/api/push', { cookie: session, body: device });
const enter = async () => cookieOf(await signIn(OWNER.password));

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  const owner = await env.DB.prepare('SELECT id FROM users').first<string>('id');
  const [own, foreign] = [newId(), newId()];
  await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, 0)', own, 'Minha');
  await run('INSERT INTO mailboxes (id, name, created_at) VALUES (?, ?, 0)', foreign, 'Outra');
  await run('INSERT INTO addresses VALUES (?, ?)', 'contato@example.com', own);
  await run('INSERT INTO addresses VALUES (?, ?)', 'alheia@example.com', foreign);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', own, owner);
  sent = [];
  status = 201;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    sent.push({
      url: request.url,
      headers: request.headers,
      body: new Uint8Array(await request.arrayBuffer()),
    });
    return new Response(null, { status });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('cifra como no exemplo da RFC 8291', async () => {
  const point = fromBase64Url(RFC.sender.point);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33)),
  };
  const keys = {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: RFC.sender.d }, P256, true, [
      'deriveBits',
    ]),
    publicKey: await crypto.subtle.importKey('jwk', jwk, P256, true, []),
  };
  const body = await encryptPush(
    RFC.text,
    { publicKey: fromBase64Url(RFC.receiver), auth: fromBase64Url(RFC.auth) },
    { keys, salt: fromBase64Url(RFC.salt) },
  );
  expect(toBase64Url(body)).toBe(RFC.body);
});

describe('aparelho', () => {
  it('é o da sessão: ninguém vê o de outra, e sair o desliga', async () => {
    const { device } = await createBrowser('a');
    expect((await call('GET', '/api/push')).status).toBe(401);
    expect((await call('PUT', '/api/push', { body: device })).status).toBe(401);
    expect((await save(device)).status).toBe(204);
    const read = async (session: string) =>
      (await call('GET', '/api/push', { cookie: session })).json();
    const { publicKey } = loadConfig(env).pushKey;
    const { endpoint, locale, showsContent } = device;
    expect(await read(cookie)).toEqual({ publicKey, device: { endpoint, locale, showsContent } });

    const other = await enter();
    expect(await read(other)).toEqual({ publicKey, device: null });
    await call('DELETE', '/api/push', { cookie: other });
    expect(await devices()).toEqual(['a']);

    await call('DELETE', '/api/session', { cookie });
    expect(await devices()).toEqual([]);
  });

  it('muda de sessão junto com o navegador', async () => {
    const { device } = await createBrowser('a');
    await save(device);
    const other = await enter();
    expect((await save(device, other)).status).toBe(204);
    expect((await call('DELETE', '/api/push', { cookie: other })).status).toBe(204);
    expect(await devices()).toEqual([]);
  });

  it.each([
    'http://fcm.googleapis.com/a',
    'https://localhost/a',
    'https://169.254.169.254/a',
    'https://evil.example/fcm.googleapis.com',
    'https://fcm.googleapis.com.evil.example/a',
    'https://evilpush.apple.com/a',
    'https://fcm.googleapis.com@evil.example/a',
  ])('recusa o endereço %s', async (endpoint) => {
    const { device } = await createBrowser('a');
    expect((await save({ ...device, endpoint })).status).toBe(400);
  });
});

describe('aviso', () => {
  it('leva remetente, assunto e a conversa, só para quem se inscreveu', async () => {
    const browser = await createBrowser('a');
    await save(browser.device);
    const id = await receive(mail({ subject: 'Reunião' }));
    const [push] = sent;
    if (push === undefined) throw new Error('Nada enviado');
    expect(push.url).toBe(browser.device.endpoint);
    expect(new TextDecoder().decode(push.body)).not.toContain('João');
    const { notification } = await browser.open(push.body);
    expect(notification).toMatchObject({ title: 'João', body: 'Reunião' });
    expect(JSON.stringify(notification.data)).toContain(`/?thread=${id}`);
  });

  it('assina com a chave da instalação', async () => {
    const browser = await createBrowser('a');
    await save(browser.device);
    await receive(mail());
    const header = sent[0]?.headers.get('Authorization') ?? '';
    const [, content = '', signature = '', publicKey = ''] =
      /^vapid t=(.+\..+)\.(.+), k=(.+)$/.exec(header) ?? [];
    const claims = JSON.parse(
      new TextDecoder().decode(fromBase64Url(content.split('.')[1] ?? '')),
    ) as { aud: string; exp: number; sub: string };
    expect(claims).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: ORIGIN });
    expect(claims.exp * 1000 - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    const curve = { name: 'ECDSA', namedCurve: 'P-256' };
    const key = await crypto.subtle.importKey('raw', fromBase64Url(publicKey), curve, false, [
      'verify',
    ]);
    const isValid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      fromBase64Url(signature),
      new TextEncoder().encode(content),
    );
    expect(isValid).toBe(true);
  });

  it('sem conteúdo, diz só que chegou, no idioma do aparelho', async () => {
    const browser = await createBrowser('a');
    await save({ ...browser.device, showsContent: false, locale: 'en' });
    await receive(mail({ subject: 'Segredo' }));
    const { notification } = await browser.open(sent[0]?.body ?? new Uint8Array());
    expect(notification.title).toBe('New message');
    expect(JSON.stringify(notification)).not.toMatch(/Segredo|João/);
  });

  it('de backup com falha vai só para dono e admin', async () => {
    const browser = await createBrowser('a');
    await save(browser.device);
    await notifyBackupFailure(env);
    const { notification } = await browser.open(sent[0]?.body ?? new Uint8Array());
    expect(notification.title).toBe('O backup falhou');
    expect(JSON.stringify(notification.data)).toContain('/settings/backup');

    await run("UPDATE users SET role = 'member'");
    await notifyBackupFailure(env);
    expect(sent).toHaveLength(1);
  });

  it('não sai para a caixa alheia nem para a sessão vencida', async () => {
    await save((await createBrowser('a')).device);
    await receive(mail(), 'alheia@example.com');
    await run('UPDATE sessions SET expires_at = 1');
    await receive(mail({ id: 'outra@example.org' }));
    expect(sent).toEqual([]);
  });

  it('esquece o aparelho que não existe mais, e só ele', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await save((await createBrowser('a')).device);
    status = 500;
    await receive(mail({ id: 'uma@example.org' }));
    expect(await devices()).toEqual(['a']);
    expect(JSON.stringify(error.mock.calls)).not.toContain('googleapis');
    status = 410;
    await receive(mail({ id: 'duas@example.org' }));
    expect(await devices()).toEqual([]);
  });

  it('uma falha não impede a mensagem nem os outros aparelhos', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { ...(await createBrowser('a')).device, p256dh: `B${'A'.repeat(86)}` };
    await save(broken);
    await save((await createBrowser('b')).device, await enter());
    await receive(mail());
    expect(sent.map(({ url }) => url)).toEqual([`${HOST}b`]);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM messages').first('n')).toBe(1);
  });

  it('não sai para o aparelho que já mostra o Andoriko, só para os outros', async () => {
    await save((await createBrowser('a')).device);
    await save((await createBrowser('b')).device, await enter());
    const response = await exports.default.fetch(`${ORIGIN}/api/live`, {
      headers: { Upgrade: 'websocket', Origin: ORIGIN, Cookie: cookie },
    });
    const socket = response.webSocket;
    if (!socket) throw new Error('Sem WebSocket');
    const received: unknown[] = [];
    socket.addEventListener('message', ({ data }) => received.push(data));
    socket.accept();
    const arrive = async (id: string) => {
      const pongs = received.filter((data) => data === LIVE_PONG).length;
      socket.send(LIVE_PING);
      await vi.waitFor(() => {
        expect(received.filter((data) => data === LIVE_PONG)).toHaveLength(pongs + 1);
      });
      sent = [];
      await receive(mail({ id }));
      return sent.map(({ url }) => url.slice(HOST.length)).sort();
    };
    expect(await arrive('1@example.org')).toEqual(['a', 'b']);
    socket.send(LIVE_VISIBLE);
    expect(await arrive('2@example.org')).toEqual(['b']);
    socket.send(LIVE_HIDDEN);
    expect(await arrive('3@example.org')).toEqual(['a', 'b']);
    socket.close();
  });
});
