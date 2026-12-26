import {
  mailboxListSchema,
  messageChangeResultSchema,
  messagePageSchema,
  threadSchema,
  type MessageId,
  type TargetFolder,
  type UserId,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { newId } from '../../ids';
import worker from '../../index';
import {
  QUEUE_AHEAD,
  queueMessage,
  UNDO_DELAY,
  type OutboundJob,
  type OutgoingContent,
} from './outbound.service';
import { recoverOutbox } from './recover-outbox';

const OWN = newId();
const FOREIGN = newId();
const RFC_ID = 'abc@example.com';
const MINUTE = 60_000;
const CONTENT: OutgoingContent = {
  from: 'Contato@Example.com',
  recipients: [
    { kind: 'to', name: 'Bia', address: 'bia@example.org' },
    { kind: 'cc', name: '', address: 'caio@example.org' },
    { kind: 'bcc', name: '', address: 'oculta@example.org' },
  ],
  subject: 'Orçamento',
  text: 'Segue o valor combinado.',
};

let cookie: string;
let user: { id: UserId; name: string };

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const outboxOf = (id: string) =>
  env.DB.prepare('SELECT * FROM outbox WHERE message_id = ?').bind(id).first();

/** Fila e provedor que só anotam o que receberam. */
function fakes(
  send: () => Promise<EmailSendResult> = () => Promise.resolve({ messageId: `<${RFC_ID}>` }),
) {
  const email = vi.fn(send);
  const queue = vi.fn(() => Promise.resolve());
  const sendBatch = vi.fn(() => Promise.resolve());
  const bindings = {
    ...env,
    EMAIL: { send: email } as unknown as SendEmail,
    OUTBOUND: { send: queue, sendBatch } as unknown as Queue<OutboundJob>,
  };
  return { bindings, email, queue, sendBatch };
}

const refuse = (code: string) => () =>
  Promise.reject(Object.assign(new Error('recusado para bia@example.org'), { code }));

/** Entrega um aviso. Devolve `ack` ou em quantos segundos ele volta. */
async function consume(id: string, bindings: typeof env) {
  const ack = vi.fn();
  const retry = vi.fn<(options?: QueueRetryOptions) => void>();
  const job = {
    id: 'aviso',
    timestamp: new Date(),
    attempts: 1,
    body: { messageId: id },
    ack,
    retry,
  };
  const batch = { queue: 'teste-outbound', messages: [job] } as unknown as MessageBatch;
  await worker.queue(batch, bindings);
  expect(ack.mock.calls.length + retry.mock.calls.length).toBe(1);
  return retry.mock.lastCall ? retry.mock.lastCall[0]?.delaySeconds : 'ack';
}

/** Avança só o relógio: o banco e a fila continuam funcionando. */
function passTime(time: number) {
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + time);
}

async function thread(id: MessageId, as = cookie) {
  const response = await call('GET', `/api/threads/${id}`, { cookie: as });
  expect(response.status).toBe(200);
  return threadSchema.parse(await response.json()).messages;
}

async function list(view: string, as = cookie) {
  const response = await call('GET', `/api/messages?view=${view}`, { cookie: as });
  return messagePageSchema.parse(await response.json()).messages;
}

async function move(messageIds: string[], folder: TargetFolder) {
  const body = { change: { folder }, target: { messageIds } };
  const response = await call('POST', '/api/messages/changes', { cookie, body });
  expect(response.status).toBe(200);
  return messageChangeResultSchema.parse(await response.json()).undo;
}

const folderOf = (id: string) =>
  env.DB.prepare('SELECT folder FROM messages WHERE id = ?').bind(id).first('folder');

/** A contagem que aparece no menu. */
async function problems(as = cookie) {
  const response = await call('GET', '/api/mailboxes', { cookie: as });
  return mailboxListSchema.parse(await response.json()).mailboxes[0]?.problems;
}

/** Outra pessoa, com a mesma senha. Entra na caixa se for pedido. */
async function addPerson(isMember: boolean): Promise<string> {
  await run(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     SELECT ?, 'Rui', 'rui@example.com', password_hash, 0 FROM users`,
    FOREIGN,
  );
  if (isMember)
    await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', OWN, FOREIGN);
  return cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockReturnValue();
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  const id = (await env.DB.prepare('SELECT id FROM users').first<UserId>('id')) ?? ('' as UserId);
  user = { id, name: 'Ana' };
  await run(
    "INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Contato', 0), (?, 'Alheia', 0)",
    OWN,
    FOREIGN,
  );
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (?, ?)', OWN, id);
  await run(
    "INSERT INTO addresses VALUES ('contato@example.com', ?), ('alheia@example.com', ?)",
    OWN,
    FOREIGN,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('enviar', () => {
  it('sai uma vez só, mesmo com a fila entregando duas vezes', async () => {
    const { bindings, email, queue } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    expect(queue).toHaveBeenCalledExactlyOnceWith({ messageId: id }, { delaySeconds: 10 });

    passTime(UNDO_DELAY);
    expect(await consume(id, bindings)).toBe('ack');
    expect(await consume(id, bindings)).toBe('ack');

    expect(email).toHaveBeenCalledExactlyOnceWith({
      from: { name: 'Ana', email: 'contato@example.com' },
      to: [{ name: 'Bia', email: 'bia@example.org' }],
      cc: ['caio@example.org'],
      bcc: ['oculta@example.org'],
      subject: 'Orçamento',
      text: 'Segue o valor combinado.',
    });
    expect(await outboxOf(id)).toMatchObject({ status: 'sent', failure: null });
  });

  it.each([{ html: '' }, {}])('só com assunto, sai com uma linha em branco: %j', async (body) => {
    const { bindings, email } = fakes();
    const id = await queueMessage(bindings, user, { ...CONTENT, text: '', ...body });
    passTime(UNDO_DELAY);
    expect(await consume(id, bindings)).toBe('ack');
    const [sent] = email.mock.lastCall as unknown as [object];
    expect(sent).toMatchObject({ text: '\n' });
    expect(sent).not.toHaveProperty('html');
    expect(await outboxOf(id)).toMatchObject({ status: 'sent' });
  });

  it('sai uma vez só com dois consumidores ao mesmo tempo', async () => {
    const { bindings, email } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    await Promise.all([consume(id, bindings), consume(id, bindings), consume(id, bindings)]);
    expect(email).toHaveBeenCalledOnce();
  });

  it('um aviso adiantado espera o prazo de desfazer', async () => {
    const { bindings, email } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    const delay = Number(await consume(id, bindings));
    expect(delay).toBeGreaterThan(5);
    expect(delay).toBeLessThanOrEqual(UNDO_DELAY / 1_000);
    expect(email).not.toHaveBeenCalled();
  });

  it.each([
    ['só texto', {}],
    ['HTML e assunto vazio', { html: '<div>a</div>', subject: '' }],
  ])('o binding local aceita o formato da mensagem: %s', async (_, content) => {
    const { bindings } = fakes();
    const id = await queueMessage(bindings, user, { ...CONTENT, ...content });
    passTime(UNDO_DELAY);
    await consume(id, { ...bindings, EMAIL: env.EMAIL });
    expect(await outboxOf(id)).toMatchObject({ status: 'sent' });
  });

  it('a resposta recebida entra na conversa da enviada', async () => {
    const { bindings } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    await consume(id, bindings);
    const reply = await receive(mail({ id: 'resposta@example.org', refs: `<${RFC_ID}>` }));
    expect((await thread(id)).map((message) => message.id)).toEqual([id, reply]);
  });

  it('só envia pelo endereço de uma caixa da pessoa', async () => {
    const { bindings, queue } = fakes();
    for (const from of ['alheia@example.com', 'ninguem@example.com']) {
      await expect(queueMessage(bindings, user, { ...CONTENT, from })).rejects.toMatchObject({
        status: 403,
        code: 'sender_not_allowed',
      });
    }
    expect(queue).not.toHaveBeenCalled();
    expect(await env.DB.prepare('SELECT count(*) AS n FROM messages').first('n')).toBe(0);
  });

  it('com a fila fora do ar, guarda a mensagem para o cron', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    const { bindings, queue, sendBatch } = fakes();
    queue.mockRejectedValueOnce(new Error('sem fila'));
    const id = await queueMessage(bindings, user, CONTENT);
    expect(error).toHaveBeenCalledOnce();
    await recoverOutbox(bindings, Date.now() + 16 * MINUTE);
    expect(sendBatch).toHaveBeenCalledExactlyOnceWith([{ body: { messageId: id } }]);
  });
});

describe('falhas', () => {
  async function sendWith(send: () => Promise<EmailSendResult>) {
    const { bindings, email } = fakes(send);
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    return { id, bindings, email, result: await consume(id, bindings) };
  }

  it.each([
    ['E_SENDER_DOMAIN_NOT_CONFIGURED', 'sender_not_configured'],
    ['E_RECIPIENT_SUPPRESSED', 'recipient_refused'],
    ['E_CONTENT_TOO_LARGE', 'too_large'],
    ['E_CODIGO_NOVO', 'rejected'],
  ])('%s é definitiva', async (code, failure) => {
    const { id, result } = await sendWith(refuse(code));
    expect(result).toBe('ack');
    expect(await outboxOf(id)).toMatchObject({ status: 'failed', failure });
  });

  it('a temporária tenta de novo com espera crescente, até desistir', async () => {
    const { id, bindings, email, result } = await sendWith(refuse('E_RATE_LIMIT_EXCEEDED'));
    expect(result).toBe(60);
    expect(await outboxOf(id)).toMatchObject({ status: 'scheduled', failure: 'limit_reached' });

    const delays: unknown[] = [];
    for (let attempt = 2; attempt <= 8; attempt += 1) {
      passTime(70 * MINUTE);
      delays.push(await consume(id, bindings));
    }
    expect(delays).toEqual([120, 240, 480, 960, 1920, 3840, 'ack']);
    expect(email).toHaveBeenCalledTimes(8);
    expect(await outboxOf(id)).toMatchObject({ status: 'failed', failure: 'limit_reached' });
  });

  it('sem resposta clara, não envia de novo', async () => {
    const { id, bindings, email } = await sendWith(() => Promise.reject(new Error('conexão')));
    expect(await outboxOf(id)).toMatchObject({ status: 'unknown', failure: null });
    await consume(id, bindings);
    expect(email).toHaveBeenCalledOnce();
  });

  it('não registra endereço nem assunto no log', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    await sendWith(refuse('E_DELIVERY_FAILED'));
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/example\.org|Orçamento/);
  });

  it('o envio interrompido vira dúvida, e não sai de novo', async () => {
    const { bindings, email, sendBatch } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    await run("UPDATE outbox SET status = 'sending', changed_at = ?", Date.now());
    await recoverOutbox(bindings, Date.now() + 10 * MINUTE);
    expect(await outboxOf(id)).toMatchObject({ status: 'sending' });
    await recoverOutbox(bindings, Date.now() + 21 * MINUTE);
    expect(await outboxOf(id)).toMatchObject({ status: 'unknown' });
    await consume(id, bindings);
    expect(email).not.toHaveBeenCalled();
    expect(sendBatch).not.toHaveBeenCalled();
  });

  it('depois de um dia parada, falha em vez de sair sem avisar', async () => {
    const { bindings, sendBatch } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    await recoverOutbox(bindings, Date.now() + 25 * 60 * MINUTE);
    expect(await outboxOf(id)).toMatchObject({ status: 'failed', failure: 'unavailable' });
    expect(sendBatch).not.toHaveBeenCalled();
  });
});

describe('agendar', () => {
  const HOUR = 60 * MINUTE;
  const act = (method: string, path: string, as: string | undefined = cookie) =>
    call(method, `/api/outbox/${path}`, { cookie: as });

  it('fica nos agendados até a hora, e a fila só recebe o que sai logo', async () => {
    const { bindings, queue } = fakes();
    const sendAt = Date.now() + 30 * HOUR;
    const id = await queueMessage(bindings, user, { ...CONTENT, sendAt });
    expect(queue).not.toHaveBeenCalled();
    expect(await list('scheduled')).toMatchObject([
      { id, receivedAt: sendAt, people: ['Bia', 'caio@example.org'], problem: null },
    ]);
    for (const view of ['sent', 'all', 'starred']) expect(await list(view)).toEqual([]);

    const soon = Date.now() + 5 * MINUTE;
    await queueMessage(bindings, user, { ...CONTENT, sendAt: soon });
    expect(queue).toHaveBeenCalledOnce();
  });

  it('o cron põe na fila o que sai até a próxima passada, com o atraso exato', async () => {
    const { bindings, email, sendBatch } = fakes();
    const sendAt = Date.now() + 30 * HOUR;
    const id = await queueMessage(bindings, user, { ...CONTENT, sendAt });
    await recoverOutbox(bindings, sendAt - QUEUE_AHEAD);
    expect(sendBatch).not.toHaveBeenCalled();
    await recoverOutbox(bindings, sendAt - 14 * MINUTE);
    expect(sendBatch).toHaveBeenCalledExactlyOnceWith([
      { body: { messageId: id }, delaySeconds: 14 * 60 },
    ]);

    expect(await consume(id, bindings)).toBe(24 * 60 * 60);
    expect(email).not.toHaveBeenCalled();
    passTime(30 * HOUR);
    const now = Date.now();
    expect(await consume(id, bindings)).toBe('ack');
    expect(email).toHaveBeenCalledOnce();
    expect(await list('scheduled')).toEqual([]);
    expect(await list('sent')).toMatchObject([{ id, receivedAt: now, unreadCount: 0 }]);
  });

  it('recusa hora passada ou distante demais', async () => {
    for (const time of [-MINUTE, 366 * 24 * HOUR]) {
      const content = { ...CONTENT, sendAt: Date.now() + time };
      await expect(queueMessage(fakes().bindings, user, content)).rejects.toMatchObject({
        status: 400,
        code: 'invalid_send_time',
      });
    }
  });

  it('não muda de pasta sem ser cancelada, e cancelar a apaga', async () => {
    const { bindings, email } = fakes();
    const sendAt = Date.now() + HOUR;
    const id = await queueMessage(bindings, user, { ...CONTENT, sendAt });
    expect(await move([id], 'trash')).toEqual([]);
    expect(await folderOf(id)).toBe('scheduled');
    expect((await act('DELETE', id)).status).toBe(204);
    passTime(HOUR);
    expect(await consume(id, bindings)).toBe('ack');
    expect(email).not.toHaveBeenCalled();
  });

  it('sai na hora se a pessoa pedir', async () => {
    const { bindings, email } = fakes();
    const id = await queueMessage(bindings, user, { ...CONTENT, sendAt: Date.now() + 30 * HOUR });
    expect((await act('POST', `${id}/send`)).status).toBe(204);
    expect(await consume(id, bindings)).toBe('ack');
    expect(email).toHaveBeenCalledOnce();
    const again = await act('POST', `${id}/send`);
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('already_sent');
  });

  it('a que ficou parada falha, e vai para os enviados com aviso', async () => {
    const { bindings } = fakes();
    const sendAt = Date.now() + HOUR;
    const id = await queueMessage(bindings, user, { ...CONTENT, sendAt });
    await recoverOutbox(bindings, sendAt + 25 * HOUR);
    expect(await folderOf(id)).toBe('sent');
    expect(await list('sent')).toMatchObject([{ id, problem: 'failed', unreadCount: 1 }]);
  });
});

describe('avisar e tentar de novo', () => {
  const retry = (id: string, as: string | undefined = cookie) =>
    call('POST', `/api/outbox/${id}/send`, { cookie: as });

  async function fail(error: () => Promise<EmailSendResult>) {
    const { bindings } = fakes(error);
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    await consume(id, bindings);
    return id;
  }
  const lost = () => Promise.reject(new Error('conexão'));

  it.each([
    ['failed', refuse('E_CONTENT_TOO_LARGE')],
    ['unknown', lost],
  ])('%s aparece na lista e no menu, até alguém abrir', async (problem, error) => {
    const id = await fail(error);
    expect(await list('sent')).toMatchObject([{ id, problem, unreadCount: 1 }]);
    expect(await problems()).toBe(1);
    const body = { change: { isRead: true }, target: { messageIds: [id] } };
    await call('POST', '/api/messages/changes', { cookie, body });
    expect(await problems()).toBe(0);
    expect(await list('sent')).toMatchObject([{ problem }]);
  });

  it.each([
    ['falhou', refuse('E_CONTENT_TOO_LARGE')],
    ['ficou em dúvida', lost],
  ])('a que %s sai de novo quando a pessoa pede', async (_, error) => {
    const id = await fail(error);
    expect((await retry(id)).status).toBe(204);
    expect(await outboxOf(id)).toMatchObject({ status: 'scheduled', failure: null, attempts: 0 });
    const { bindings, email } = fakes();
    expect(await consume(id, bindings)).toBe('ack');
    expect(email).toHaveBeenCalledOnce();
    expect(await list('sent')).toMatchObject([{ id, problem: null }]);
    expect(await problems()).toBe(0);
  });

  it('a que falhou pode ser desfeita, e a que está em dúvida não', async () => {
    const failed = await fail(refuse('E_CONTENT_TOO_LARGE'));
    expect((await call('DELETE', `/api/outbox/${failed}`, { cookie })).status).toBe(204);
    const unknown = await fail(lost);
    expect((await call('DELETE', `/api/outbox/${unknown}`, { cookie })).status).toBe(409);
  });

  it('só vale para quem enviou, com acesso à caixa', async () => {
    const id = await fail(refuse('E_CONTENT_TOO_LARGE'));
    expect((await call('POST', `/api/outbox/${id}/send`)).status).toBe(401);
    const other = await addPerson(true);
    expect((await retry(id, other)).status).toBe(404);
    expect(await problems(other)).toBe(1);
    for (const invalid of [await receive(mail()), newId(), 'abc']) {
      expect((await retry(invalid)).status).toBe(404);
    }
    await run('DELETE FROM mailbox_members WHERE user_id = ?', user.id);
    expect((await retry(id)).status).toBe(404);
    expect(await outboxOf(id)).toMatchObject({ status: 'failed' });
  });
});

describe('desfazer', () => {
  const undo = (id: string, as: string | undefined = cookie) =>
    call('DELETE', `/api/outbox/${id}`, { cookie: as });

  it('no prazo, nunca envia', async () => {
    const { bindings, email } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    expect((await undo(id)).status).toBe(204);
    passTime(UNDO_DELAY);
    expect(await consume(id, bindings)).toBe('ack');
    expect(email).not.toHaveBeenCalled();
    for (const table of ['messages', 'message_recipients', 'outbox', 'message_search']) {
      expect(await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first('n')).toBe(0);
    }
  });

  it('depois que saiu, recusa e mantém a mensagem', async () => {
    const { bindings } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    await consume(id, bindings);
    const response = await undo(id);
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('already_sent');
    expect(await thread(id)).toHaveLength(1);
  });

  it('não vale sem sessão, para mensagem recebida nem para id inválido', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    expect((await call('DELETE', `/api/outbox/${id}`)).status).toBe(401);
    const received = await receive(mail());
    for (const other of [received, newId(), 'abc']) expect((await undo(other)).status).toBe(404);
    expect(await outboxOf(id)).toMatchObject({ status: 'scheduled' });
  });

  it.each([true, false])('não vale para outra pessoa (membro da caixa: %s)', async (isMember) => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    expect((await undo(id, await addPerson(isMember))).status).toBe(404);
    expect(await outboxOf(id)).toMatchObject({ status: 'scheduled' });
  });

  it('não vale para quem perdeu o acesso à caixa', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    await run('DELETE FROM mailbox_members');
    expect((await undo(id)).status).toBe(404);
  });
});

describe('enviados', () => {
  it('mostra para quem foi, sem a cópia oculta', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    expect(await list('sent')).toEqual([
      expect.objectContaining({ id, folder: 'sent', unreadCount: 0 }),
    ]);
    const [row] = await list('sent');
    expect(row?.people.toSorted()).toEqual(['Bia', 'caio@example.org']);
    expect(await list('inbox')).toEqual([]);
    expect((await list('all'))[0]?.people).toEqual(['Ana']);
  });

  it('a cópia oculta só aparece para quem enviou', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    const kinds = async (as: string) =>
      (await thread(id, as))[0]?.recipients.map(({ kind }) => kind);
    expect(await kinds(cookie)).toEqual(['to', 'cc', 'bcc']);

    const other = await addPerson(true);
    expect(await kinds(other)).toEqual(['to', 'cc']);
    const body = { text: 'oculta', timeZone: 'UTC', view: 'all' };
    const found = await call('POST', '/api/messages/search', { cookie: other, body });
    expect(messagePageSchema.parse(await found.json()).messages).toEqual([]);
  });

  it('quem não acessa a caixa não vê a mensagem', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    const other = await addPerson(false);
    expect((await call('GET', `/api/threads/${id}`, { cookie: other })).status).toBe(404);
    expect((await call('GET', `/api/messages/${id}/body`, { cookie: other })).status).toBe(404);
    expect(await list('sent', other)).toEqual([]);
  });

  it('não tem original para baixar', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    expect((await call('GET', `/api/messages/${id}/original`, { cookie })).status).toBe(404);
  });

  it('nunca vai para a entrada nem para o arquivo', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    expect(await move([id], 'archive')).toEqual([]);
    expect(await folderOf(id)).toBe('sent');
    await move([id], 'trash');
    expect(await folderOf(id)).toBe('trash');
    await move([id], 'inbox');
    expect(await folderOf(id)).toBe('sent');
  });

  it('desfazer a exclusão devolve cada mensagem à pasta dela', async () => {
    const id = await queueMessage(fakes().bindings, user, CONTENT);
    const received = await receive(mail());
    for (const { change, target } of await move([id, received], 'trash')) {
      await call('POST', '/api/messages/changes', { cookie, body: { change, target } });
    }
    expect([await folderOf(id), await folderOf(received)]).toEqual(['sent', 'inbox']);
  });
});

describe('avisos de entrega', () => {
  type Event = 'deferred' | 'delivered' | 'bounced' | 'failed' | 'rejected' | 'complained';

  async function sendOne() {
    const { bindings } = fakes();
    const id = await queueMessage(bindings, user, CONTENT);
    passTime(UNDO_DELAY);
    await consume(id, bindings);
    return id;
  }

  /** Entrega um aviso no formato do Cloudflare. Devolve `ack` ou em quantos segundos ele volta. */
  async function report(
    event: Event,
    { recipient = 'bia@example.org', messageId = `<${RFC_ID}>`, age = 0, body = {} } = {},
  ) {
    const ack = vi.fn();
    const retry = vi.fn<(options?: QueueRetryOptions) => void>();
    const job = {
      id: 'aviso',
      timestamp: new Date(Date.now() - age),
      attempts: 1,
      body: {
        type: `cf.email.sending.message.${event}`,
        source: { type: 'email.sending' },
        payload: { eventId: 'evento', messageId, recipient, subject: 'Orçamento', ...body },
      },
      ack,
      retry,
    };
    const batch = { queue: 'teste-outbound-events', messages: [job] } as unknown as MessageBatch;
    await worker.queue(batch, env);
    expect(ack.mock.calls.length + retry.mock.calls.length).toBe(1);
    return retry.mock.lastCall ? retry.mock.lastCall[0]?.delaySeconds : 'ack';
  }

  async function deliveryOf(id: MessageId, address = 'bia@example.org', as = cookie) {
    const [message] = await thread(id, as);
    return message?.recipients.find((recipient) => recipient.address === address)?.delivery;
  }

  it('cada destinatário tem o seu estado', async () => {
    const id = await sendOne();
    expect(await deliveryOf(id)).toBeNull();
    await report('delivered', { body: { delivery: { smtpResponse: '250 OK' } } });
    await report('bounced', {
      recipient: 'CAIO@example.org',
      body: { bounce: { type: 'hard', reason: '550 5.1.1 '.repeat(100) } },
    });
    expect(await deliveryOf(id)).toEqual({ status: 'delivered', detail: '250 OK' });
    const bounced = await deliveryOf(id, 'caio@example.org');
    expect(bounced?.status).toBe('bounced');
    expect(bounced?.detail.length).toBeLessThanOrEqual(500);
    expect(await deliveryOf(id, 'oculta@example.org')).toBeNull();
  });

  it.each<[string, Event[], string]>([
    ['repetido', ['delivered', 'delivered'], 'delivered'],
    ['atraso depois da entrega', ['delivered', 'deferred'], 'delivered'],
    ['atraso antes da entrega', ['deferred', 'delivered'], 'delivered'],
    ['atraso depois da devolução', ['bounced', 'deferred'], 'bounced'],
    ['o primeiro fim vence', ['failed', 'delivered'], 'bounced'],
    ['reclamação depois da entrega', ['delivered', 'complained'], 'complained'],
    ['entrega depois da reclamação', ['complained', 'delivered'], 'complained'],
    ['recusada', ['rejected'], 'bounced'],
  ])('%s', async (_, events, status) => {
    const id = await sendOne();
    for (const event of events) expect(await report(event)).toBe('ack');
    expect((await deliveryOf(id))?.status).toBe(status);
  });

  it('um aviso que chega antes do registro do envio volta depois', async () => {
    expect(await report('delivered')).toBe(30);
    const id = await sendOne();
    expect(await report('delivered')).toBe('ack');
    expect((await deliveryOf(id))?.status).toBe('delivered');
  });

  it('ignora a mensagem de outro sistema e o destinatário desconhecido', async () => {
    const id = await sendOne();
    expect(await report('bounced', { messageId: '<outra@example.com>', age: 6 * MINUTE })).toBe(
      'ack',
    );
    expect(await report('bounced', { recipient: 'ninguem@example.org' })).toBe('ack');
    expect(await deliveryOf(id)).toBeNull();
  });

  it('descarta o formato desconhecido sem registrar o conteúdo', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    expect(await report('aberta' as Event)).toBe('ack');
    expect(JSON.stringify(error.mock.calls)).not.toContain('example.org');
  });

  describe('endereços suprimidos', () => {
    const HARD = { bounce: { type: 'hard', reason: '550 5.1.1 User unknown' } };
    const suppressed = async () => {
      const { results } = await env.DB.prepare(
        'SELECT address, reason FROM suppressed_addresses ORDER BY address',
      ).all();
      return results.map(({ address, reason }) => `${String(address)} ${String(reason)}`);
    };

    it.each<[string, Event, object, string[]]>([
      ['devolução definitiva', 'bounced', HARD, ['bia@example.org bounced']],
      ['reclamação', 'complained', {}, ['bia@example.org complained']],
      ['devolução temporária', 'bounced', { bounce: { type: 'soft' } }, []],
      [
        'recusa por política de quem recebe',
        'bounced',
        { ...HARD, delivery: { smtpEnhancedStatusCode: '5.7.26' } },
        [],
      ],
      ['falha do provedor', 'failed', {}, []],
      ['atraso', 'deferred', { bounce: { type: 'soft' } }, []],
    ])('%s', async (_, event, body, expected) => {
      await sendOne();
      await report(event, { recipient: 'Bia@Example.org', body });
      expect(await suppressed()).toEqual(expected);
    });

    it('um aviso repetido ou de outro sistema não põe ninguém na lista', async () => {
      await sendOne();
      await report('bounced', { body: HARD });
      await run('DELETE FROM suppressed_addresses');
      await report('bounced', { body: HARD });
      await report('bounced', { messageId: '<outra@example.com>', age: 6 * MINUTE, body: HARD });
      await report('bounced', { recipient: 'ninguem@example.org', body: HARD });
      expect(await suppressed()).toEqual([]);
    });

    it('uma entrega tira quem devolveu, mas não quem reclamou', async () => {
      await sendOne();
      await run(
        "INSERT INTO suppressed_addresses VALUES ('bia@example.org', 'bounced', 0), ('caio@example.org', 'complained', 0)",
      );
      await report('delivered');
      await report('delivered', { recipient: 'caio@example.org' });
      expect(await suppressed()).toEqual(['caio@example.org complained']);
    });
  });

  it('a entrega da cópia oculta só aparece para quem enviou', async () => {
    const id = await sendOne();
    await report('bounced', { recipient: 'oculta@example.org' });
    expect((await deliveryOf(id, 'oculta@example.org'))?.status).toBe('bounced');
    const other = await addPerson(true);
    expect(JSON.stringify(await thread(id, other))).not.toContain('oculta@example.org');
    expect([await problems(), await problems(other)]).toEqual([1, 0]);
    expect(await list('sent')).toMatchObject([{ problem: 'bounced' }]);
    expect(await list('sent', other)).toMatchObject([{ problem: null }]);
  });

  it('a devolução avisa uma vez, mesmo repetida', async () => {
    const id = await sendOne();
    await report('delivered', { recipient: 'caio@example.org' });
    expect(await problems()).toBe(0);
    await report('bounced');
    expect(await list('sent')).toMatchObject([{ id, problem: 'bounced', unreadCount: 1 }]);
    await run('UPDATE messages SET is_read = 1');
    await report('bounced');
    expect(await problems()).toBe(0);
  });
});
