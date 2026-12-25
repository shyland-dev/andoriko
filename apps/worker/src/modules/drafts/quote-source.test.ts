import {
  draftSchema,
  draftSendResultSchema,
  threadSchema,
  type DraftSource,
  type MessageId,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { newId } from '../../ids';
import worker from '../../index';
import { UNDO_DELAY } from '../outbound/outbound.service';
import { cleanQuote } from './quote-source';

const RICH = [
  'Content-Type: multipart/mixed; boundary=m',
  '',
  '--m',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html><body bgcolor="#fff"><p onclick="x()">Oi</p><script>x()</script><img src="cid:foto@x"></body></html>',
  '--m',
  'Content-Type: image/png; name=foto.png',
  'Content-Disposition: inline; filename=foto.png',
  'Content-ID: <foto@x>',
  'Content-Transfer-Encoding: base64',
  '',
  'AAEC',
  '--m',
  'Content-Type: application/pdf; name=nota.pdf',
  'Content-Disposition: attachment; filename=nota.pdf',
  'Content-Transfer-Encoding: base64',
  '',
  'AwQ=',
  '--m--',
].join('\r\n');
const HEADING = 'Em 24 de dez., João <joao@example.org> escreveu:';

let cookie: string;
let id: string;
let mailboxId: string;

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

async function addMailbox(address: string, email = OWNER.email): Promise<string> {
  const mailbox = newId();
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Caixa', 0)", mailbox);
  await run('INSERT INTO addresses VALUES (?, ?)', address, mailbox);
  await run(
    'INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users WHERE email = ?',
    mailbox,
    email,
  );
  return mailbox;
}

function receiveRich() {
  const [head = ''] = mail({ id: 'a@example.org' }).split('\r\n\r\n');
  return receive(`${head.replace(/\r\nContent-Type:[^\r]*/, '')}\r\n${RICH}`);
}

const save = (
  messageId: MessageId,
  source: Partial<DraftSource> = {},
  from = 'contato@example.com',
) =>
  call('PUT', `/api/drafts/${id}`, {
    cookie,
    body: {
      revision: 0,
      content: {
        from,
        recipients: [{ kind: 'to', name: '', address: 'joao@example.org' }],
        subject: 'Re: Teste',
        body: [{ type: 'paragraph', content: [{ type: 'text', text: 'Combinado.' }] }],
        source: {
          kind: 'reply',
          messageId,
          heading: HEADING,
          hasQuote: true,
          attachments: [],
          ...source,
        },
      },
    },
  });

const send = (as = cookie) =>
  call('POST', `/api/drafts/${id}/send`, { cookie: as, body: { revision: 1 } });

async function sent(): Promise<MessageId> {
  const response = await send();
  expect(response.status).toBe(202);
  return draftSendResultSchema.parse(await response.json()).messageId;
}

async function deliver(messageId: MessageId) {
  const email = vi.fn<(message: EmailMessageBuilder) => Promise<EmailSendResult>>(() =>
    Promise.resolve({ messageId: '<r@example.com>' }),
  );
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + UNDO_DELAY);
  const batch = {
    queue: 'teste-outbound',
    messages: [{ id: 'aviso', body: { messageId }, ack: vi.fn(), retry: vi.fn() }],
  } as unknown as MessageBatch;
  await worker.queue(batch, { ...env, EMAIL: { send: email } as unknown as SendEmail });
  const message = email.mock.lastCall?.[0];
  if (message === undefined) throw new Error('A mensagem não saiu');
  return message;
}

async function readThread(threadId: string) {
  const response = await call('GET', `/api/threads/${threadId}`, { cookie });
  return threadSchema.parse(await response.json()).messages;
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  id = newId();
  mailboxId = await addMailbox('contato@example.com');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('responder', () => {
  it('continua a conversa, com os cabeçalhos e a citação', async () => {
    const original = await receive(
      mail({
        id: 'b@example.org',
        refs: '<z@example.org> <a@example.org>',
        body: 'Vamos <hoje>?\nSim',
      }),
    );
    await save(original);
    const messageId = await sent();
    const email = await deliver(messageId);
    expect(email.headers).toEqual({
      'In-Reply-To': '<b@example.org>',
      References: '<z@example.org> <a@example.org> <b@example.org>',
    });
    expect(email.text).toBe(`Combinado.\n\n${HEADING}\n> Vamos <hoje>?\n> Sim`);
    expect(email.html).toContain('João &lt;joao@example.org&gt; escreveu:');
    expect(email.html).toContain('Vamos &lt;hoje&gt;?<br>Sim</blockquote>');

    const answer = await receive(mail({ id: 'c@example.org', refs: '<r@example.com>' }));
    const messages = await readThread(original);
    expect(messages.map((message) => message.id)).toEqual([original, messageId, answer]);
    expect(messages[1]?.snippet).toBe('Combinado.');
  });

  it('leva a imagem do corpo citado, e não os outros anexos', async () => {
    await save(await receiveRich());
    const email = await deliver(await sent());
    expect(email.attachments).toMatchObject([
      { filename: 'foto.png', type: 'image/png', disposition: 'inline', contentId: 'foto@x' },
    ]);
    expect(email.html).toContain('src="cid:foto@x"');
    expect(email.html).not.toMatch(/script|onclick|<body|<html/);
  });

  it('sem a citação, vai só o que a pessoa escreveu, na mesma conversa', async () => {
    const original = await receiveRich();
    await save(original, { hasQuote: false });
    const email = await deliver(await sent());
    expect(email).toMatchObject({ text: 'Combinado.', html: '<div>Combinado.</div>' });
    expect(email.attachments).toBeUndefined();
    expect(email.headers?.['In-Reply-To']).toBe('<a@example.org>');
    expect(await readThread(original)).toHaveLength(2);
  });

  it('por outra caixa, começa uma conversa nela', async () => {
    const other = await addMailbox('vendas@example.com');
    const original = await receive(mail({ id: 'a@example.org' }));
    await save(original, {}, 'vendas@example.com');
    const messageId = await sent();
    expect(await readThread(original)).toHaveLength(1);
    expect(await readThread(messageId)).toMatchObject([{ mailboxId: other }]);
  });

  it('um Message-ID que o provedor recusaria não vai no cabeçalho', async () => {
    await save(await receive(mail({ id: 'ã@example.org' })));
    expect((await deliver(await sent())).headers).toBeUndefined();
  });

  it('desfazer apaga as cópias e devolve o rascunho com a citação', async () => {
    await save(await receiveRich());
    const messageId = await sent();
    const filesOf = async () => (await env.RAW.list({ prefix: `messages/${messageId}/` })).objects;
    expect(await filesOf()).toHaveLength(2);
    expect((await call('DELETE', `/api/outbox/${messageId}`, { cookie })).status).toBe(204);
    expect(await filesOf()).toEqual([]);
    const draft = draftSchema.parse(
      await (await call('GET', `/api/drafts/${id}`, { cookie })).json(),
    );
    expect(draft.content.source).toMatchObject({ kind: 'reply', heading: HEADING });
  });
});

describe('encaminhar', () => {
  it('leva os anexos escolhidos e as imagens do corpo', async () => {
    const original = await receiveRich();
    await save(original, { kind: 'forward', attachments: [1] });
    const draft = draftSchema.parse(
      await (await call('GET', `/api/drafts/${id}`, { cookie })).json(),
    );
    expect(draft.sourceAttachments.map(({ fileName }) => fileName)).toEqual([
      'foto.png',
      'nota.pdf',
    ]);
    const email = await deliver(await sent());
    expect(email.attachments?.map(({ filename, disposition }) => [filename, disposition])).toEqual([
      ['foto.png', 'inline'],
      ['nota.pdf', 'attachment'],
    ]);
    expect(new Uint8Array(email.attachments?.[1]?.content as ArrayBuffer)).toEqual(
      new Uint8Array([3, 4]),
    );
    expect(email.html).not.toContain('<blockquote');
  });
});

describe('acesso à original', () => {
  it('não cita, não mostra nem anexa a mensagem de outra pessoa', async () => {
    const original = await receiveRich();
    await run('DELETE FROM mailbox_members WHERE mailbox_id = ?', mailboxId);
    await addMailbox('minha@example.com');
    await save(original, { attachments: [1] }, 'minha@example.com');
    const draft = draftSchema.parse(
      await (await call('GET', `/api/drafts/${id}`, { cookie })).json(),
    );
    expect(draft.sourceAttachments).toEqual([]);
    expect(await errorCode(await send())).toBe('source_missing');
  });

  it('sem nada dela, a mensagem sai como nova', async () => {
    const original = await receiveRich();
    await run('DELETE FROM mailbox_members WHERE mailbox_id = ?', mailboxId);
    await addMailbox('minha@example.com');
    await save(original, { hasQuote: false }, 'minha@example.com');
    const messageId = await sent();
    expect((await deliver(messageId)).headers).toBeUndefined();
    expect((await readThread(messageId))[0]?.threadId).toBe(messageId);
  });

  it('exige sessão e o dono do rascunho', async () => {
    await save(await receive(mail()));
    await run(
      `INSERT INTO users (id, name, email, password_hash, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    expect((await send(other)).status).toBe(404);
    expect((await send('')).status).toBe(401);
  });
});

describe('cleanQuote', () => {
  it('tira o que executa e mantém a formatação', async () => {
    const { html } = await cleanQuote(
      '<!DOCTYPE html><html><head><title>t</title><style>p{color:red}</style></head>' +
        '<body style="color:#111"><!-- c --><a href=" javascript:x()">a</a>' +
        '<form action="x"><input><b>oi</b></form></body></html>',
    );
    expect(html).toBe('<div style="color:#111"><a>a</a><b>oi</b></div>');
  });
});
