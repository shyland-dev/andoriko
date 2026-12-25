import { sendingDomainListSchema, type MessageId } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import PostalMime from 'postal-mime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { newId } from '../../ids';
import { buildMime } from './build-mime';
import { openProvider, sealCredential } from './open-provider';
import { createResendProvider } from './resend-provider';
import type { OutgoingMessage } from './send-provider';
import { saveProvider } from './sending-domains.repository';
import type { SmtpSocket } from './smtp-connection';
import { createSmtpProvider } from './smtp-provider';

const ID = newId() as MessageId;
const SECRET = 'senha-muito-secreta';
const HTML = '<p>Olá <img src="cid:foto@example.com"></p>';
const PIXEL = new Uint8Array(200_000).map((_, index) => index % 251);

const MESSAGE: OutgoingMessage = {
  id: ID,
  from: { name: 'Ana "Lu" Souza', address: 'ana@example.com' },
  to: [{ name: 'João da Conceição', address: 'joao@example.org' }],
  cc: [{ name: '', address: 'caio@example.org' }],
  bcc: [{ name: 'Oculta', address: 'oculta@example.org' }],
  subject: 'Orçamento de dezembro com um assunto bem comprido para quebrar em mais de uma linha 🎄',
  text: 'Olá\r\n.\r\nfim',
  html: HTML,
  attachments: [
    {
      fileName: 'foto.png',
      contentType: 'image/png',
      contentId: 'foto@example.com',
      isInline: true,
      content: PIXEL.buffer,
    },
    {
      fileName: 'relatório anual de prestação de contas da associação de moradores.pdf',
      contentType: 'inválido',
      contentId: null,
      isInline: false,
      content: PIXEL.buffer,
    },
  ],
  references: ['a@example.org', 'b@example.org'],
};

const mimeOf = (message: OutgoingMessage) =>
  [...buildMime(message, { rfcId: 'x@example.com', date: new Date(0) })].join('');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildMime', () => {
  it('monta uma mensagem que se lê de volta igual', async () => {
    const raw = mimeOf(MESSAGE);
    const read = await PostalMime.parse(raw);
    expect(read).toMatchObject({
      messageId: '<x@example.com>',
      inReplyTo: '<b@example.org>',
      references: '<a@example.org> <b@example.org>',
      from: MESSAGE.from,
      to: MESSAGE.to,
      cc: MESSAGE.cc,
      subject: MESSAGE.subject,
      date: '1970-01-01T00:00:00.000Z',
    });
    expect(read.text?.trim()).toBe('Olá\n.\nfim');
    expect(read.html?.trim()).toBe(HTML);
    expect(read.attachments.map(({ filename, disposition }) => [filename, disposition])).toEqual([
      ['foto.png', 'inline'],
      [MESSAGE.attachments[1]?.fileName, 'attachment'],
    ]);
    expect(read.attachments[0]?.contentId).toBe('<foto@example.com>');
    expect(read.attachments[1]?.mimeType).toBe('application/octet-stream');
    for (const { content } of read.attachments) {
      expect(new Uint8Array(content as ArrayBuffer)).toEqual(PIXEL);
    }
  });

  it('só usa ASCII, linhas curtas e nenhuma que comece com ponto', () => {
    const lines = mimeOf(MESSAGE).split('\r\n');
    expect(lines.every((line) => /^[\x20-\x7e]*$/.test(line) && line.length <= 100)).toBe(true);
    expect(lines.some((line) => line.startsWith('.'))).toBe(false);
  });

  it('não revela a cópia oculta', () => {
    expect(mimeOf(MESSAGE)).not.toContain('oculta@');
    expect(mimeOf({ ...MESSAGE, to: [], cc: [] })).toContain('To: undisclosed-recipients:;');
  });

  it('não deixa um nome abrir outro cabeçalho', async () => {
    const evil = 'x\r\nBcc: espiao@example.org';
    const read = await PostalMime.parse(
      mimeOf({
        ...MESSAGE,
        subject: evil,
        from: { name: evil, address: 'ana@example.com' },
        attachments: MESSAGE.attachments.map((file) => ({ ...file, fileName: evil })),
      }),
    );
    expect(read.bcc).toBeUndefined();
    expect(read.headers.some(({ key }) => key === 'bcc')).toBe(false);
  });

  it('com texto só, não cria partes', async () => {
    const raw = mimeOf({ ...MESSAGE, html: null, attachments: [], references: [] });
    expect(raw).not.toContain('multipart');
    expect(raw).not.toContain('References');
    expect((await PostalMime.parse(raw)).text?.trim()).toBe('Olá\n.\nfim');
  });
});

type Answer = (command: string) => string | undefined;

const ACCEPTS: Answer = (command) => {
  if (command.startsWith('EHLO')) return '250-smtp.example.org\r\n250-STARTTLS\r\n250 AUTH PLAIN';
  if (command === 'STARTTLS') return '220 pronto';
  if (command.startsWith('AUTH')) return '235 ok';
  if (command === 'DATA') return '354 manda';
  if (command === 'QUIT') return '221 tchau';
  return '250 ok';
};

/** Servidor em memória. `undefined` derruba a conexão. */
function fakeServer(answer: Answer) {
  const log: string[] = [];
  let data = '';
  const create = (isUpgrade: boolean): SmtpSocket => {
    let pending = '';
    let isReading = false;
    let output!: ReadableStreamDefaultController<Uint8Array>;
    const say = (text: string) => {
      output.enqueue(new TextEncoder().encode(`${text}\r\n`));
    };
    const reply = (command: string) => {
      const text = answer(command);
      if (text === undefined) output.close();
      else say(text);
      if (command === 'DATA' && text?.startsWith('354')) isReading = true;
    };
    return {
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          output = controller;
          if (!isUpgrade) say('220 smtp.example.org');
        },
      }),
      writable: new WritableStream<Uint8Array>({
        write(chunk: Uint8Array) {
          const text = new TextDecoder().decode(chunk);
          if (isReading) {
            data += text;
            if (!data.endsWith('\r\n.\r\n')) return;
            isReading = false;
            reply('FIM');
            return;
          }
          pending += text;
          for (let end = pending.indexOf('\r\n'); end !== -1; end = pending.indexOf('\r\n')) {
            const command = pending.slice(0, end);
            pending = pending.slice(end + 2);
            log.push(command);
            reply(command);
          }
        },
      }),
      startTls: () => {
        log.push('(tls)');
        return create(true) as Socket;
      },
      close: () => Promise.resolve(),
    };
  };
  const open = vi.fn(() => create(false));
  return { log, open, readData: () => data };
}

function smtp(answer: Answer = ACCEPTS, port: 465 | 587 = 465) {
  const server = fakeServer(answer);
  const settings = { host: 'smtp.example.org', port, username: 'ana' };
  return { ...server, provider: createSmtpProvider(settings, SECRET, server.open) };
}

/** Responde diferente a um comando só. */
const but =
  (start: string, text: string | undefined): Answer =>
  (command) =>
    command.startsWith(start) ? text : ACCEPTS(command);

describe('SMTP', () => {
  it('envia para todos, e a cópia oculta só aparece no envelope', async () => {
    const { provider, log, open, readData } = smtp();
    expect(await provider.send(MESSAGE)).toEqual({ status: 'sent', rfcId: `${ID}@example.com` });
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ port: 465 }), 'on');
    expect(log).toEqual([
      'EHLO example.com',
      `AUTH PLAIN ${btoa(`\0ana\0${SECRET}`)}`,
      'MAIL FROM:<ana@example.com>',
      'RCPT TO:<joao@example.org>',
      'RCPT TO:<caio@example.org>',
      'RCPT TO:<oculta@example.org>',
      'DATA',
      'QUIT',
    ]);
    const read = await PostalMime.parse(readData().slice(0, -5));
    expect(read.subject).toBe(MESSAGE.subject);
    expect(readData()).not.toContain('oculta@');
  });

  it('na 587, a senha só vai depois do TLS', async () => {
    const { provider, log, open } = smtp(ACCEPTS, 587);
    expect((await provider.send(MESSAGE)).status).toBe('sent');
    expect(open).toHaveBeenCalledWith(expect.anything(), 'starttls');
    expect(log.slice(0, 4)).toEqual(['EHLO example.com', 'STARTTLS', '(tls)', 'EHLO example.com']);
  });

  it('sem TLS no servidor, a senha não sai', async () => {
    const { provider, log } = smtp(but('STARTTLS', '502 não tem'), 587);
    expect(await provider.send(MESSAGE)).toEqual({ status: 'failed', failure: 'unavailable' });
    expect(log.some((command) => command.startsWith('AUTH'))).toBe(false);
  });

  it('entra com LOGIN quando o servidor não tem PLAIN', async () => {
    const { provider, log } = smtp((command) => {
      if (command.startsWith('EHLO')) return '250 AUTH LOGIN';
      if (command === 'AUTH LOGIN' || command === btoa('ana')) return '334 VXNlcg==';
      if (command === btoa(SECRET)) return '235 ok';
      return ACCEPTS(command);
    });
    expect((await provider.send(MESSAGE)).status).toBe('sent');
    expect(log.slice(1, 4)).toEqual(['AUTH LOGIN', btoa('ana'), btoa(SECRET)]);
  });

  it.each([
    ['AUTH', '535 não', { status: 'failed', failure: 'credential_refused' }],
    ['AUTH', '454 agora não', { status: 'postponed', failure: 'unavailable' }],
    ['MAIL', '553 não', { status: 'failed', failure: 'sender_not_configured' }],
    ['MAIL', '552 grande', { status: 'failed', failure: 'too_large' }],
    ['RCPT TO:<caio', '550 não existe', { status: 'failed', failure: 'recipient_refused' }],
    ['RCPT TO:<caio', '451 depois', { status: 'postponed', failure: 'unavailable' }],
    ['RCPT TO:<caio', undefined, { status: 'postponed', failure: 'unavailable' }],
    ['DATA', undefined, { status: 'postponed', failure: 'unavailable' }],
    ['FIM', '554 spam', { status: 'failed', failure: 'rejected' }],
    ['FIM', '451 depois', { status: 'postponed', failure: 'unavailable' }],
    // O servidor recebeu tudo e sumiu: ninguém sabe se saiu.
    ['FIM', undefined, { status: 'unknown' }],
    ['QUIT', undefined, { status: 'sent', rfcId: `${ID}@example.com` }],
  ])('%s respondido com %s', async (start, text, outcome) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { provider, readData } = smtp(but(start, text));
    expect(await provider.send(MESSAGE)).toEqual(outcome);
    if (start.startsWith('RCPT')) expect(readData()).toBe('');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/@|senha/);
  });

  it('confere a senha sem enviar nada', async () => {
    const good = smtp();
    expect(await good.provider.check()).toBe('ok');
    expect(good.log.some((command) => command.startsWith('MAIL'))).toBe(false);
    expect(await smtp(but('AUTH', '535 não')).provider.check()).toBe('credential_refused');
    expect(await smtp(but('AUTH', '454 depois')).provider.check()).toBe('unreachable');
    expect(await smtp(but('EHLO', undefined)).provider.check()).toBe('unreachable');
  });
});

const EMAIL_ID = '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794';
const respond = (status: number, body: unknown) => () =>
  Promise.resolve(Response.json(body, { status }));

describe('Resend', () => {
  it('envia uma vez só, e guarda o id que o destinatário vê', async () => {
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(respond(200, { id: EMAIL_ID }))
      .mockImplementationOnce(respond(200, { message_id: '<visto@example.com>' }));
    const outcome = await createResendProvider('re_1').send(MESSAGE);
    expect(outcome).toEqual({ status: 'sent', rfcId: 'visto@example.com' });
    const [, init] = fetched.mock.calls[0] ?? [];
    expect(init?.headers).toEqual({ Authorization: 'Bearer re_1', 'Idempotency-Key': ID });
    const body = JSON.parse(await (init?.body as Blob).text()) as Record<string, unknown>;
    expect(body).toMatchObject({
      from: '"Ana Lu Souza" <ana@example.com>',
      to: ['"João da Conceição" <joao@example.org>'],
      cc: ['caio@example.org'],
      bcc: ['"Oculta" <oculta@example.org>'],
      headers: { 'In-Reply-To': '<b@example.org>' },
      attachments: [
        { filename: 'foto.png', content_type: 'image/png', content_id: 'foto@example.com' },
        { content_type: 'application/octet-stream' },
      ],
    });
    const [file] = body.attachments as { content: string }[];
    expect(Uint8Array.from(atob(file?.content ?? ''), (c) => c.charCodeAt(0))).toEqual(PIXEL);
  });

  it('com uma chave que só envia, a mensagem sai sem o id', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(respond(200, { id: EMAIL_ID }))
      .mockImplementationOnce(respond(401, { name: 'restricted_api_key' }));
    const outcome = await createResendProvider('re_1').send({ ...MESSAGE, attachments: [] });
    expect(outcome).toEqual({ status: 'sent', rfcId: null });
  });

  it.each([
    [401, 'validation_error', '', { status: 'failed', failure: 'credential_refused' }],
    [403, 'suspended_api_key', '', { status: 'failed', failure: 'account_suspended' }],
    [
      403,
      'validation_error',
      'not verified',
      { status: 'failed', failure: 'sender_not_configured' },
    ],
    [403, 'validation_error', 'testing emails', { status: 'failed', failure: 'recipient_refused' }],
    [409, 'concurrent_idempotent_requests', '', { status: 'postponed', failure: 'unavailable' }],
    [409, 'invalid_idempotent_request', '', { status: 'unknown' }],
    [422, 'invalid_attachment', '', { status: 'failed', failure: 'rejected' }],
    [429, 'daily_quota_exceeded', '', { status: 'postponed', failure: 'limit_reached' }],
    [500, 'application_error', '', { status: 'postponed', failure: 'unavailable' }],
  ])('%i %s %s', async (status, name, message, outcome) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(respond(status, { name, message }));
    expect(await createResendProvider('re_1').send(MESSAGE)).toEqual(outcome);
  });

  it('sem resposta, tenta de novo com a mesma chave de repetição', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('caiu'));
    const outcome = await createResendProvider('re_1').send(MESSAGE);
    expect(outcome).toEqual({ status: 'postponed', failure: 'unavailable' });
  });

  it.each([
    [422, 'ok'],
    [401, 'credential_refused'],
    [403, 'credential_refused'],
    [500, 'unreachable'],
  ])('confere a chave: %i vira %s', async (status, result) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(respond(status, {}));
    expect(await createResendProvider('re_1').check()).toBe(result);
  });
});

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const stored = () =>
  env.DB.prepare('SELECT * FROM send_providers').first<{ settings: string; credential: string }>();

describe('domínios de envio', () => {
  const OWN = newId();
  const OTHER = newId();
  const RESEND = { kind: 'resend', credential: SECRET };
  let cookie: string;

  beforeEach(async () => {
    await resetDatabase();
    cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
    const owner = await env.DB.prepare('SELECT id FROM users').first<string>('id');
    for (const [id, address] of [
      [OWN, 'contato@example.com'],
      [OTHER, 'outra@example.org'],
    ]) {
      await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Caixa', 0)", id);
      await run('INSERT INTO addresses (address, mailbox_id) VALUES (?, ?)', address, id);
    }
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', OWN, owner);
  });

  const save = (body: unknown, domain = 'example.com', as: string | undefined = cookie) =>
    call('PUT', `/api/sending-domains/${domain}`, { cookie: as, body });

  async function list(as = cookie) {
    const response = await call('GET', '/api/sending-domains', { cookie: as });
    return sendingDomainListSchema.parse(await response.json()).domains;
  }

  it('começa no Cloudflare, e só mostra o domínio de quem acessa todas as caixas', async () => {
    expect(await list()).toEqual([{ domain: 'example.com', provider: { kind: 'cloudflare' } }]);
    await run('INSERT INTO addresses (address, mailbox_id) VALUES (?, ?)', 'b@example.com', OTHER);
    expect(await list()).toEqual([]);
  });

  it('guarda a credencial cifrada, e ela não volta', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(respond(422, {}));
    expect((await save(RESEND)).status).toBe(204);
    const row = await stored();
    expect(JSON.stringify(row)).not.toContain(SECRET);
    const response = await call('GET', '/api/sending-domains', { cookie });
    const text = await response.text();
    expect(text).toContain('resend');
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(row?.credential);

    expect((await save({ kind: 'cloudflare' })).status).toBe(204);
    expect(await stored()).toBeNull();
  });

  it('não guarda o que o provedor recusou', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(respond(401, {}));
    const refused = await save(RESEND);
    expect([refused.status, await errorCode(refused)]).toEqual([422, 'credential_refused']);
    fetched.mockImplementation(respond(500, {}));
    expect(await errorCode(await save(RESEND))).toBe('provider_unreachable');
    expect(await stored()).toBeNull();
  });

  it('recusa quem não pode, e nada chega ao provedor', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect((await call('GET', '/api/sending-domains')).status).toBe(401);
    expect((await call('PUT', '/api/sending-domains/example.com', { body: RESEND })).status).toBe(
      401,
    );
    expect((await save(RESEND, 'example.org')).status).toBe(404);
    expect((await save(RESEND, 'inexistente.com')).status).toBe(404);
    await run('UPDATE sessions SET verified_at = 0');
    expect(await errorCode(await save(RESEND))).toBe('confirmation_required');
    expect(fetched).not.toHaveBeenCalled();
  });

  it('quem não acessa a caixa não vê nem muda o domínio', async () => {
    await run(
      `INSERT INTO users (id, name, email, password_hash, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    expect(await list(other)).toEqual([]);
    expect((await save({ kind: 'cloudflare' }, 'example.com', other)).status).toBe(404);
  });

  it.each([
    { kind: 'resend' },
    { kind: 'smtp', host: 'smtp.example.org', port: 25, username: 'a', credential: 'b' },
    { kind: 'smtp', host: '10.0.0.1', port: 465, username: 'a', credential: 'b' },
    { kind: 'smtp', host: 'localhost', port: 465, username: 'a', credential: 'b' },
    { kind: 'smtp', host: 'smtp.example.org', port: 465, username: 'a' },
  ])('recusa %j', async (body) => {
    expect((await save(body)).status).toBe(400);
  });

  it('usa o provedor do domínio de quem envia', async () => {
    const sealed = await sealCredential(SECRET, env.ENCRYPTION_KEY, 'example.com');
    const provider = { settings: { kind: 'resend' } as const, credential: sealed };
    await saveProvider(env.DB, 'example.com', provider, 0);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(respond(422, {}));
    await (await openProvider(env, 'Ana@Example.com')).send(MESSAGE);
    expect(fetched.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: `Bearer ${SECRET}`,
    });

    fetched.mockClear();
    const email = vi.fn(() => Promise.resolve({ messageId: '<c@example.org>' }));
    const bindings = { ...env, EMAIL: { send: email } as unknown as SendEmail };
    await (await openProvider(bindings, 'ana@example.org')).send(MESSAGE);
    expect(email).toHaveBeenCalledOnce();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('credencial que não abre falha com motivo, em vez de sair por outro lugar', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Cifrada para outro domínio.
    const sealed = await sealCredential(SECRET, env.ENCRYPTION_KEY, 'example.org');
    await saveProvider(
      env.DB,
      'example.com',
      { settings: { kind: 'resend' }, credential: sealed },
      0,
    );
    const provider = await openProvider(env, 'ana@example.com');
    expect(await provider.send(MESSAGE)).toEqual({
      status: 'failed',
      failure: 'credential_refused',
    });
    expect(error).toHaveBeenCalledOnce();
  });
});
