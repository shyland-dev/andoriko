import {
  mailboxListSchema,
  messageBodySchema,
  messageChangeResultSchema,
  messagePageSchema,
  threadSchema,
  type MessageChange,
  type MessageListQuery,
  type MessageTarget,
  type UserId,
} from '@andoriko/contracts';
import { parseSearch } from '@andoriko/core';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { newId } from '../../ids';
import { htmlKeyOf } from './message-files';
import { listMessages, PAGE_SIZE } from './message-list.repository';
import { MAX_REMOTE_IMAGE } from './remote-image';

const OWN = newId();
const SECOND = newId();
const FOREIGN = newId();
const FOREIGN_ADDRESS = 'alheia@example.com';

let cookie: string;
let userId: string;

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const get = (path: string, as: string | undefined = cookie) => call('GET', path, { cookie: as });

async function list(query = 'view=inbox') {
  const response = await get(`/api/messages?${query}`);
  expect(response.status).toBe(200);
  return messagePageSchema.parse(await response.json());
}

const idsOf = async (query?: string) => (await list(query)).messages.map(({ id }) => id);

async function search(text: string, rest = {}) {
  const body = { text, timeZone: 'America/Sao_Paulo', view: 'all', ...rest };
  const response = await call('POST', '/api/messages/search', { cookie, body });
  expect(response.status).toBe(200);
  return messagePageSchema.parse(await response.json()).messages.map(({ id }) => id);
}

/** Banco que soma as linhas lidas. */
function countingDatabase() {
  const counter = { read: 0 };
  const prepare = (query: string) => {
    const statement = env.DB.prepare(query);
    return {
      bind: (...values: unknown[]) => ({
        all: async () => {
          const result = await statement.bind(...values).all();
          counter.read += result.meta.rows_read;
          return result;
        },
      }),
    };
  };
  return { counter, database: { prepare } as unknown as D1Database };
}

async function change(change: MessageChange, target: unknown) {
  const response = await call('POST', '/api/messages/changes', {
    cookie,
    body: { change, target },
  });
  expect(response.status).toBe(200);
  return messageChangeResultSchema.parse(await response.json());
}

/** Insere direto no banco, para testar volume. A mais nova é a última. */
async function seed(count: number, mailboxId = OWN) {
  const ids = Array.from({ length: count }, () => newId());
  await run(
    `INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name, from_address,
       subject, snippet, text, size, received_at)
     SELECT value, ?, value, 'inbox', value, '', 'a@example.org', 's', '', '', 1, key + 1000
     FROM json_each(?)`,
    mailboxId,
    JSON.stringify(ids),
  );
  return ids;
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  userId = (await env.DB.prepare('SELECT id FROM users').first<string>('id')) ?? '';
  await run(
    "INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Contato', 0), (?, 'Vendas', 0), (?, 'Alheia', 0)",
    OWN,
    SECOND,
    FOREIGN,
  );
  await run(
    'INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?), (?, ?)',
    OWN,
    userId,
    SECOND,
    userId,
  );
  await run(
    "INSERT INTO addresses VALUES ('contato@example.com', ?), ('vendas@example.com', ?), (?, ?)",
    OWN,
    SECOND,
    FOREIGN_ADDRESS,
    FOREIGN,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('acesso', () => {
  it('sem sessão, nenhuma rota responde', async () => {
    const id = await receive(mail());
    for (const path of [
      '/api/mailboxes',
      '/api/messages?view=inbox',
      `/api/threads/${id}`,
      `/api/messages/${id}/body`,
      `/api/messages/${id}/original`,
      `/api/messages/${id}/attachments/0`,
    ]) {
      expect((await call('GET', path)).status).toBe(401);
    }
    const search = { text: 'oi', timeZone: 'UTC', view: 'all' };
    expect((await call('POST', '/api/messages/search', { body: search })).status).toBe(401);
    const body = { change: { isRead: true }, target: { messageIds: [id] } };
    expect((await call('POST', '/api/messages/changes', { body })).status).toBe(401);
    const image = { url: 'https://img.example.com/a.png' };
    const path = `/api/messages/${id}`;
    expect((await call('POST', `${path}/remote-image`, { body: image })).status).toBe(401);
    expect((await call('PUT', `${path}/trusted-sender`)).status).toBe(401);
    expect((await call('DELETE', `${path}/trusted-sender`)).status).toBe(401);
  });

  it('uma caixa alheia não aparece, não abre e não muda', async () => {
    const id = await receive(
      mail({
        extra: ['Content-Type: application/pdf; name=a.pdf', 'Content-Transfer-Encoding: base64'],
        body: 'aGk=',
      }),
      FOREIGN_ADDRESS,
    );
    for (const view of ['inbox', 'all', 'starred', 'archive', 'spam', 'trash']) {
      expect(await idsOf(`view=${view}`)).toEqual([]);
      expect(await idsOf(`view=${view}&groupBy=messages&mailboxId=${FOREIGN}`)).toEqual([]);
    }
    for (const text of ['joao', 'de:joao', '-nada', 'is:unread', 'tem:anexo', 'antes:2100-01-01']) {
      for (const groupBy of ['threads', 'messages']) {
        expect(await search(text, { groupBy })).toEqual([]);
        expect(await search(text, { groupBy, mailboxId: FOREIGN })).toEqual([]);
      }
    }
    for (const path of [
      `/api/threads/${id}`,
      `/api/messages/${id}/body`,
      `/api/messages/${id}/original`,
      `/api/messages/${id}/attachments/0`,
    ]) {
      expect((await get(path)).status).toBe(404);
    }
    const fetching = vi.spyOn(globalThis, 'fetch');
    const image = { cookie, body: { url: 'https://img.example.com/a.png' } };
    expect((await call('POST', `/api/messages/${id}/remote-image`, image)).status).toBe(404);
    expect(fetching).not.toHaveBeenCalled();
    await run("UPDATE messages SET dmarc = 'pass'");
    for (const method of ['PUT', 'DELETE']) {
      const response = await call(method, `/api/messages/${id}/trusted-sender`, { cookie });
      expect(response.status).toBe(404);
    }
    expect(await env.DB.prepare('SELECT * FROM trusted_senders').first()).toBeNull();
    const targets: unknown[] = [
      { messageIds: [id] },
      { threadIds: [id], view: 'inbox' },
      { view: 'inbox', until: Date.now() + 1000 },
      { view: 'inbox', mailboxId: FOREIGN, until: Date.now() + 1000 },
    ];
    for (const target of targets) {
      for (const item of [{ isRead: true }, { isStarred: true }, { folder: 'trash' as const }]) {
        expect(await change(item, target)).toEqual({ undo: [], hasMore: false });
      }
    }
    const stored = await env.DB.prepare('SELECT is_read, is_starred, folder FROM messages').first();
    expect(stored).toEqual({ is_read: 0, is_starred: 0, folder: 'inbox' });
    const response = await get('/api/mailboxes');
    const { mailboxes } = mailboxListSchema.parse(await response.json());
    expect(mailboxes.map(({ name }) => name)).toEqual(['Contato', 'Vendas']);
  });

  it('recusa id e consulta inválidos', async () => {
    expect((await get('/api/threads/1')).status).toBe(404);
    expect((await get('/api/messages/x/body')).status).toBe(404);
    for (const query of ['', 'view=x', 'view=inbox&cursor=1', 'view=inbox&extra=1']) {
      expect((await get(`/api/messages?${query}`)).status).toBe(400);
    }
  });
});

describe('lista', () => {
  it('mostra uma linha por conversa, com os totais', async () => {
    const first = await receive(mail({ id: '1@a', subject: 'Oi' }));
    const last = await receive(mail({ id: '2@a', refs: '<1@a>', subject: 'Re: Oi' }));
    await change({ isRead: true }, { messageIds: [first] });
    expect((await list()).messages).toEqual([
      expect.objectContaining({
        id: last,
        threadId: first,
        subject: 'Re: Oi',
        people: ['João'],
        messageCount: 2,
        unreadCount: 1,
      }),
    ]);
    expect(await idsOf('view=inbox&groupBy=messages')).toEqual([last, first]);
    expect(await idsOf('view=inbox&groupBy=messages&unread=true')).toEqual([last]);
  });

  it('acha a conversa não lida mesmo quando a mais recente já foi lida', async () => {
    await receive(mail({ id: '1@a' }));
    const last = await receive(mail({ id: '2@a', refs: '<1@a>' }));
    await change({ isRead: true }, { messageIds: [last] });
    expect(await idsOf('view=inbox&unread=true')).toEqual([last]);
  });

  it('percorre todas as páginas, juntando as caixas, sem repetir nem pular', async () => {
    const seeded = [...(await seed(70)), ...(await seed(70, SECOND))];
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = await list(`view=all${cursor ? `&cursor=${cursor}` : ''}`);
      expect(page.messages.length).toBeLessThanOrEqual(PAGE_SIZE);
      seen.push(...page.messages.map(({ id }) => id));
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(140);
    expect(new Set(seen)).toEqual(new Set(seeded));
  });

  it('não lê a caixa inteira para mostrar uma página', async () => {
    await seed(3_000);
    const { counter, database } = countingDatabase();
    const readsOf = async (query: Partial<MessageListQuery>, expected: number) => {
      counter.read = 0;
      const page = await listMessages(database, userId as UserId, {
        view: 'inbox',
        groupBy: 'threads',
        ...query,
      });
      expect(page.messages).toHaveLength(expected);
      expect(counter.read).toBeGreaterThan(0);
      return counter.read;
    };
    expect(await readsOf({}, PAGE_SIZE)).toBeLessThan(1_500);
    expect(await readsOf({ view: 'all' }, PAGE_SIZE)).toBeLessThan(1_500);
    // Todas e quase nenhuma não lida: procura na pasta, mas sem multiplicar as leituras.
    expect(await readsOf({ unread: 'true' }, PAGE_SIZE)).toBeLessThan(8_000);
    await run('UPDATE messages SET is_read = 1 WHERE received_at > 1000');
    expect(await readsOf({ unread: 'true' }, 1)).toBeLessThan(8_000);
  });

  it('estrela e todas deixam de fora spam e lixeira', async () => {
    const [a, b] = [await receive(mail({ id: '1@a' })), await receive(mail({ id: '2@a' }))];
    await change({ isStarred: true }, { messageIds: [a, b] });
    await change({ folder: 'trash' }, { messageIds: [a] });
    expect(await idsOf('view=starred')).toEqual([b]);
    expect(await idsOf('view=all')).toEqual([b]);
    expect(await idsOf('view=trash')).toEqual([a]);
  });

  it('conta as não lidas por caixa', async () => {
    await receive(mail());
    const response = await get('/api/mailboxes');
    const { mailboxes } = mailboxListSchema.parse(await response.json());
    expect(mailboxes[0]).toEqual({
      id: OWN,
      name: 'Contato',
      signature: [],
      spamLevel: 'normal',
      retention: { trash: null, spam: null },
      problems: 0,
      addresses: ['contato@example.com'],
      unread: { inbox: 1, spam: 0 },
    });
  });
});

describe('busca', () => {
  it('acha por palavra, prefixo, frase, exclusão e campo, sem depender de acento', async () => {
    const light = await receive(
      mail({ id: '1@a', subject: 'Conta de luz', body: 'A reunião foi adiada' }),
    );
    const water = await receive(mail({ id: '2@a', subject: 'Conta de água', body: 'Vence hoje' }));
    for (const [text, expected] of [
      ['conta', [water, light]],
      ['REUNIAO', [light]],
      ['reun*', [light]],
      ['reun', []],
      ['"conta de luz"', [light]],
      ['"luz conta"', []],
      ['conta -luz', [water]],
      ['-luz', [water]],
      ['assunto:agua', [water]],
      ['assunto:vence', []],
      ['de:joão', [water, light]],
      ['de:joao@example.org luz', [light]],
      ['para:joao', []],
      ['para:contato@example.com', [water, light]],
      ['de:contato', []],
    ] as const) {
      expect(await search(text), text).toEqual(expected);
      expect(await search(text, { groupBy: 'messages' }), text).toEqual(expected);
    }
  });

  it('filtra por estado, anexo e data', async () => {
    const plain = await receive(mail({ id: '1@a' }));
    const withFile = await receive(
      mail({
        id: '2@a',
        extra: ['Content-Type: application/pdf; name=a.pdf', 'Content-Transfer-Encoding: base64'],
        body: 'aGk=',
      }),
    );
    await change({ isRead: true }, { messageIds: [plain] });
    await change({ isStarred: true }, { messageIds: [plain] });
    await run('UPDATE messages SET received_at = ? WHERE id = ?', Date.UTC(2026, 0, 2, 2), plain);
    for (const [text, expected] of [
      ['é:naolida', [withFile]],
      ['é:lida', [plain]],
      ['is:starred', [plain]],
      ['tem:anexo', [withFile]],
      ['-tem:anexo', [plain]],
      ['arquivo:a.pdf', [withFile]],
      // 2h em UTC ainda é o dia anterior em São Paulo.
      ['antes:2026-01-02', [plain]],
      ['depois:02/01/2026', [withFile]],
      ['de:joao depois:2026-01-01 antes:2026-01-02 é:lida', [plain]],
    ] as const) {
      expect(await search(text), text).toEqual(expected);
      expect(await search(text, { groupBy: 'messages' }), text).toEqual(expected);
    }
  });

  it('mostra a conversa quando o texto está em uma mensagem anterior', async () => {
    const first = await receive(mail({ id: '1@a', body: 'orçamento' }));
    const last = await receive(mail({ id: '2@a', refs: '<1@a>', body: 'ok' }));
    expect(await search('orcamento')).toEqual([last]);
    expect(await search('orcamento', { groupBy: 'messages' })).toEqual([first]);
    // Na lixeira, a mensagem que tem o texto deixa de contar.
    await change({ folder: 'trash' }, { messageIds: [first] });
    expect(await search('orcamento')).toEqual([]);
    expect(await search('orcamento', { view: 'trash' })).toEqual([first]);
  });

  it('nunca falha com o que a pessoa digita', async () => {
    await receive(mail());
    for (const text of [
      '',
      '"',
      '""',
      '*',
      '-',
      'AND',
      'OR NOT',
      'NEAR(a b)',
      'a AND (b',
      '^a',
      '{sender}:a',
      'body:x',
      'rowid:1',
      "' OR 1=1 --",
      'a"b"c',
      '%_\\',
      '🎉 a',
      '\u0000a',
      'ß İ ﬁ',
      'antes:x',
      'a '.repeat(250),
      '-a '.repeat(166),
      'is:read '.repeat(62),
      '"'.repeat(500),
    ]) {
      await search(text);
      await search(text, { groupBy: 'messages', view: 'inbox', mailboxId: OWN });
    }
    for (const body of [
      { text: 'a'.repeat(501), timeZone: 'UTC', view: 'all' },
      { text: 'a', timeZone: 'Marte/Base', view: 'all' },
      { text: 'a', view: 'all' },
    ]) {
      expect((await call('POST', '/api/messages/search', { cookie, body })).status).toBe(400);
    }
  });

  it('pagina, e um termo raro não lê a caixa inteira', async () => {
    const ids = await seed(3_000);
    await run('INSERT INTO message_search (rowid, body) SELECT seq, ? FROM messages', 'comum');
    const rare = await receive(mail({ body: 'jabuticaba' }));
    const { counter, database } = countingDatabase();
    for (const groupBy of ['threads', 'messages'] as const) {
      const find = (text: string, cursor?: string) =>
        listMessages(
          database,
          userId as UserId,
          { view: 'all', groupBy, ...(cursor !== undefined && { cursor }) },
          parseSearch(text, 'UTC'),
        );
      counter.read = 0;
      expect((await find('jabuticaba')).messages.map(({ id }) => id)).toEqual([rare]);
      expect(counter.read).toBeLessThan(100);

      counter.read = 0;
      const first = await find('comum');
      const second = await find('comum', first.nextCursor ?? '');
      expect([...first.messages, ...second.messages].map(({ id }) => id)).toEqual(
        ids.slice(-100).reverse(),
      );
      // Ordenar por data exige ver todas as ocorrências: o custo cresce com elas, sem multiplicar.
      expect(counter.read).toBeLessThan(2 * 10 * ids.length);
    }
  });
});

describe('mudanças', () => {
  it('desfazer devolve cada mensagem para onde estava', async () => {
    const [a, b, c] = [
      await receive(mail({ id: '1@a' })),
      await receive(mail({ id: '2@a' })),
      await receive(mail({ id: '3@a' })),
    ];
    await change({ folder: 'archive' }, { messageIds: [b] });
    await change({ folder: 'trash' }, { messageIds: [c] });
    const { undo } = await change({ folder: 'trash' }, { messageIds: [a, b, c] });
    expect(undo).toHaveLength(2);
    for (const item of undo) await change(item.change, item.target);
    expect(await idsOf('view=inbox')).toEqual([a]);
    expect(await idsOf('view=archive')).toEqual([b]);
    expect(await idsOf('view=trash')).toEqual([c]);
  });

  it('mover a conversa leva só o que está na lista aberta', async () => {
    const first = await receive(mail({ id: '1@a' }));
    const last = await receive(mail({ id: '2@a', refs: '<1@a>' }));
    await change({ folder: 'trash' }, { messageIds: [first] });
    await change({ folder: 'archive' }, { threadIds: [first], view: 'inbox' });
    expect(await idsOf('view=archive')).toEqual([last]);
    expect(await idsOf('view=trash')).toEqual([first]);
  });

  it('muda a pasta inteira em partes e poupa o que chegou depois', async () => {
    await seed(5_100);
    const later = await receive(mail());
    const target: MessageTarget = { view: 'inbox', until: 1_000_000 };
    const first = await change({ folder: 'archive' }, target);
    expect(first.hasMore).toBe(true);
    // O desfazer da maior parte possível cabe em um pedido.
    const [undo] = first.undo;
    expect(undo?.target.messageIds).toHaveLength(5_000);
    expect((await change({ isRead: true }, undo?.target)).undo[0]?.target.messageIds).toHaveLength(
      5_000,
    );
    expect((await change({ folder: 'archive' }, target)).hasMore).toBe(false);
    expect(await idsOf()).toEqual([later]);
  });

  it('recusa um pedido que mistura mudanças ou não diz o alvo', async () => {
    const id = newId();
    for (const body of [
      { change: { isRead: true, folder: 'trash' }, target: { messageIds: [id] } },
      { change: { isRead: true }, target: { messageIds: [] } },
      { change: { folder: 'all' }, target: { messageIds: [id] } },
      { change: { isRead: true }, target: { view: 'inbox' } },
    ]) {
      expect((await call('POST', '/api/messages/changes', { cookie, body })).status).toBe(400);
    }
  });
});

describe('leitura', () => {
  const withFiles = mail({
    extra: ['Content-Type: multipart/mixed; boundary=b'],
    body: [
      '--b',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Olá</p><script>x</script>',
      '--b',
      'Content-Type: text/html; name="página (1).html"',
      'Content-Disposition: attachment',
      '',
      '<script>alert(1)</script>',
      '--b',
      'Content-Type: image/png; name="foto.png"',
      'Content-Disposition: inline',
      '',
      'x',
      '--b--',
    ].join('\r\n'),
  });

  it('abre a conversa em ordem, com pessoas e anexos', async () => {
    const id = await receive(withFiles);
    const thread = threadSchema.parse(await (await get(`/api/threads/${id}`)).json());
    expect(thread.isTruncated).toBe(false);
    expect(thread.messages[0]).toMatchObject({
      from: { name: 'João', address: 'joao@example.org' },
      recipients: [{ kind: 'to', address: 'contato@example.com' }, { address: 'b@example.com' }],
      attachments: [
        { position: 0, fileName: 'página (1).html', isRisky: true, isInline: false },
        { position: 1, fileName: 'foto.png', isRisky: false, isInline: true },
      ],
    });
  });

  it('entrega o corpo, e só o texto quando o HTML é grande demais', async () => {
    const id = await receive(withFiles);
    const body = async () =>
      messageBodySchema.parse(await (await get(`/api/messages/${id}/body`)).json());
    expect(await body()).toMatchObject({ isTruncated: false });
    expect((await body()).html).toContain('<p>Olá</p>');
    await env.RAW.put(htmlKeyOf(id), 'x'.repeat(2 * 1024 * 1024 + 1));
    expect(await body()).toMatchObject({ html: null, isTruncated: true });
  });

  it('um anexo HTML só baixa, sem poder abrir como página', async () => {
    const id = await receive(withFiles);
    const response = await get(`/api/messages/${id}/attachments/0`);
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(response.headers.get('Content-Disposition')).toBe(
      "attachment; filename*=UTF-8''p%C3%A1gina%20%281%29.html",
    );
    expect(await response.text()).toContain('alert(1)');
    const image = await get(`/api/messages/${id}/attachments/1`);
    expect(image.headers.get('Content-Type')).toBe('image/png');
    await image.body?.cancel();
    expect((await get(`/api/messages/${id}/attachments/9`)).status).toBe(404);
  });

  it('baixa o original sem mudar nada', async () => {
    const id = await receive(withFiles);
    const response = await get(`/api/messages/${id}/original`);
    expect(await response.text()).toBe(withFiles);
  });
});

describe('imagem remota', () => {
  const PNG = { 'Content-Type': 'image/png' };
  let count = 0;
  const load = async (url: string) => {
    const id = await receive(mail({ subject: `Imagem ${(count += 1).toString()}` }));
    return call('POST', `/api/messages/${id}/remote-image`, { cookie, body: { url } });
  };

  it('busca sem dizer quem pediu', async () => {
    const fetching = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('png', { headers: PNG })));
    const response = await load('http://img.example.com/a.png?id=1');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(await response.text()).toBe('png');
    const [url, options] = fetching.mock.calls[0] ?? [];
    expect(url).toEqual(new URL('https://img.example.com/a.png?id=1'));
    expect(Object.keys(options?.headers ?? {})).toEqual(['Accept']);
  });

  it.each(['https://10.0.0.1/a.png', 'https://mail.example.com/api/session', 'data:image/png,x'])(
    'não busca %s',
    async (url) => {
      const fetching = vi.spyOn(globalThis, 'fetch');
      expect((await load(url)).status).toBe(502);
      expect(fetching).not.toHaveBeenCalled();
    },
  );

  it('confere cada redirecionamento e para depois de três', async () => {
    const redirect = (location: string) =>
      new Response(null, { status: 302, headers: { Location: location } });
    const fetching = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => Promise.resolve(redirect('/b.png')))
      .mockImplementationOnce(() => Promise.resolve(redirect('https://192.168.0.1/c.png')));
    expect((await load('https://img.example.com/a.png')).status).toBe(502);
    expect(fetching).toHaveBeenCalledTimes(2);

    fetching.mockReset().mockImplementation(() => Promise.resolve(redirect('/a.png')));
    expect((await load('https://img.example.com/a.png')).status).toBe(502);
    expect(fetching).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['SVG', () => new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } })],
    ['página', () => new Response('<p>', { headers: { 'Content-Type': 'text/html' } })],
    ['erro', () => new Response('x', { status: 404, headers: PNG })],
    ['grande demais', () => new Response(new Uint8Array(MAX_REMOTE_IMAGE + 1), { headers: PNG })],
  ])('recusa %s', async (_name, create) => {
    // A resposta nasce dentro do pedido: fora dele, o Worker não conseguiria ler.
    const fetching = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(create()));
    expect((await load('https://img.example.com/a.png')).status).toBe(502);
    expect(fetching).toHaveBeenCalledOnce();
  });

  it('responde quando o site não atende', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fora do ar'));
    expect((await load('https://img.example.com/a.png')).status).toBe(502);
  });
});

describe('remetente de confiança', () => {
  const isTrusted = async (id: string) =>
    threadSchema.parse(await (await get(`/api/threads/${id}`)).json()).messages[0]?.isSenderTrusted;
  const change = async (method: string, id: string) =>
    (await call(method, `/api/messages/${id}/trusted-sender`, { cookie })).status;

  it('vale para as outras mensagens dele, só com DMARC aprovado', async () => {
    const [first, second] = [await receive(mail()), await receive(mail({ subject: 'Outra' }))];
    expect(await change('PUT', first)).toBe(409);
    await run("UPDATE messages SET dmarc = 'pass' WHERE id = ?", first);
    expect(await isTrusted(first)).toBe(false);
    expect(await change('PUT', first)).toBe(204);
    expect(await change('PUT', first)).toBe(204);
    expect(await isTrusted(first)).toBe(true);
    // Mesmo endereço, sem prova de que é ele.
    expect(await isTrusted(second)).toBe(false);
    await run("UPDATE messages SET dmarc = 'pass' WHERE id = ?", second);
    expect(await isTrusted(second)).toBe(true);
    expect(await change('DELETE', second)).toBe(204);
    expect(await isTrusted(first)).toBe(false);
  });

  it('é de cada pessoa', async () => {
    const id = await receive(mail());
    await run("UPDATE messages SET dmarc = 'pass'");
    await run(
      "INSERT INTO users (id, name, email, password_hash, created_at) VALUES ('outra', 'B', 'b@example.com', 'x', 0)",
    );
    await run("INSERT INTO trusted_senders VALUES ('outra', 'joao@example.org', 0)");
    expect(await isTrusted(id)).toBe(false);
  });
});
