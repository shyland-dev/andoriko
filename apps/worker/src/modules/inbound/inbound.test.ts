import { createExecutionContext, createMessageBatch, getQueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetDatabase } from '../../../test/api';
import worker from '../../index';
import { rawKeyOf, type InboundJob } from './inbound.service';

const ADDRESS = 'contato@example.com';
const RAW = 'From: ana@example.org\r\nTo: contato@example.com\r\nSubject: Teste\r\n\r\nOlá.\r\n';

function emailTo(to: string) {
  const bytes = new TextEncoder().encode(RAW);
  const setReject = vi.fn();
  const message = {
    from: 'ana@example.org',
    to,
    raw: new Response(bytes).body,
    rawSize: bytes.length,
    headers: new Headers(),
    setReject,
  } as unknown as ForwardableEmailMessage;
  return { message, setReject };
}

/** Guarda os avisos em vez de publicar, para o consumidor só rodar quando o teste pedir. */
function fakeQueue() {
  const jobs: InboundJob[] = [];
  const send = (job: InboundJob) => {
    jobs.push(job);
    return Promise.resolve();
  };
  return { jobs, queue: { send } as unknown as Queue<InboundJob> };
}

async function consume(queue: string, body: unknown, bindings = env) {
  const batch = createMessageBatch(queue, [
    { id: 'aviso', timestamp: new Date(), attempts: 1, body },
  ]);
  const context = createExecutionContext();
  await worker.queue(batch, bindings);
  return getQueueResult(batch, context);
}

async function receive(to = ADDRESS): Promise<InboundJob> {
  const { jobs, queue } = fakeQueue();
  await worker.email(emailTo(to).message, { ...env, INBOUND: queue });
  const [job] = jobs;
  if (job === undefined) throw new Error('Nenhum aviso publicado');
  return job;
}

const deliveries = async () =>
  (await env.DB.prepare('SELECT * FROM inbound_deliveries').all()).results;
const originals = async () => (await env.RAW.list({ prefix: 'inbound/' })).objects;

beforeEach(async () => {
  await resetDatabase();
  const stored = await originals();
  await env.RAW.delete(stored.map(({ key }) => key));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO mailboxes (id, name, created_at) VALUES ('caixa', 'Contato', 0)"),
    env.DB.prepare('INSERT INTO addresses (address, mailbox_id) VALUES (?, ?)').bind(
      ADDRESS,
      'caixa',
    ),
  ]);
});

describe('receber', () => {
  it('leva a mensagem do e-mail ao banco, passando pela fila', async () => {
    await worker.email(emailTo('Contato@Example.com').message, env);
    await vi.waitFor(async () => {
      expect(await deliveries()).toEqual([
        expect.objectContaining({ recipient: ADDRESS, size: RAW.length + 1, status: 'processed' }),
      ]);
    }, 10_000);
  });

  it('guarda o original sem mudar nenhum byte', async () => {
    const { deliveryId } = await receive();
    const object = await env.RAW.get(rawKeyOf(deliveryId));
    expect(await object?.text()).toBe(RAW);
  });

  it('a etiqueta chega à caixa do endereço, e o destinatário fica como veio', async () => {
    await consume('andoriko-inbound', await receive('Contato+Loja+x@example.com'));
    expect(await deliveries()).toEqual([
      expect.objectContaining({ recipient: 'contato+loja+x@example.com', status: 'processed' }),
    ]);
    const { message, setReject } = emailTo('outro+loja@example.com');
    await worker.email(message, env);
    expect(setReject).toHaveBeenCalledOnce();
  });

  it('recusa um endereço desconhecido sem guardar nada', async () => {
    const { jobs, queue } = fakeQueue();
    const { message, setReject } = emailTo('outro@example.com');
    await worker.email(message, { ...env, INBOUND: queue });
    expect(setReject).toHaveBeenCalledOnce();
    expect(jobs).toEqual([]);
    expect(await originals()).toEqual([]);
  });

  it('devolve erro, e não recusa, quando o banco, o R2 ou a fila falham', async () => {
    const fail = () => Promise.reject(new Error('indisponível'));
    const { queue } = fakeQueue();
    const broken = [
      { DB: env.EMPTY_DB, INBOUND: queue },
      { RAW: { put: fail } as unknown as R2Bucket, INBOUND: queue },
      { INBOUND: { send: fail } as unknown as Queue<InboundJob> },
    ];
    for (const bindings of broken) {
      const { message, setReject } = emailTo(ADDRESS);
      await expect(worker.email(message, { ...env, ...bindings })).rejects.toThrow();
      expect(setReject).not.toHaveBeenCalled();
    }
  });

  it('uma falha no banco não leva o endereço para o log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bindings = { ...env, DB: env.EMPTY_DB };
    const error: unknown = await worker
      .email(emailTo(ADDRESS).message, bindings)
      .catch((reason: unknown) => reason);
    await consume('andoriko-inbound', await receive(), bindings);
    const calls: unknown[] = log.mock.calls.flat();
    const logged = [error, ...calls].map((item) =>
      item instanceof Error ? `${item.message} ${item.stack ?? ''}` : String(item),
    );
    log.mockRestore();
    expect(logged.join()).toContain('no such table');
    expect(logged.join()).not.toContain(ADDRESS);
  });

  it('duas tentativas da mesma mensagem não apagam uma à outra', async () => {
    await receive();
    await receive();
    expect(await originals()).toHaveLength(2);
  });
});

describe('fila', () => {
  it('o mesmo aviso repetido registra uma entrega só', async () => {
    const job = await receive();
    await consume('andoriko-inbound', job);
    expect((await consume('andoriko-inbound', job)).explicitAcks).toEqual(['aviso']);
    expect(await deliveries()).toHaveLength(1);
  });

  it('pede nova tentativa quando o banco falha', async () => {
    const job = await receive();
    const result = await consume('andoriko-inbound', job, { ...env, DB: env.EMPTY_DB });
    expect(result.explicitAcks).toEqual([]);
    expect(result.retryMessages).toEqual([expect.objectContaining({ msgId: 'aviso' })]);
  });

  it('um aviso inválido não impede os outros do lote', async () => {
    const job = await receive();
    const batch = createMessageBatch('andoriko-inbound', [
      { id: 'invalido', timestamp: new Date(), attempts: 1, body: { deliveryId: '../x' } },
      { id: 'valido', timestamp: new Date(), attempts: 1, body: job },
    ]);
    await worker.queue(batch, env);
    const result = await getQueueResult(batch, createExecutionContext());
    expect(result.explicitAcks).toEqual(['valido']);
    expect(await deliveries()).toHaveLength(1);
  });

  it('a fila de falhas marca a entrega, registrada antes ou não, e não mexe na concluída', async () => {
    const [done, stopped, unknown] = [await receive(), await receive(), await receive()];
    await consume('andoriko-inbound', done);
    await env.DB.prepare('DELETE FROM addresses').run();
    await consume('andoriko-inbound', stopped);
    const jobs = [done, stopped, unknown];
    for (const job of jobs) await consume('andoriko-inbound-failed', job);
    const statuses = new Map((await deliveries()).map(({ id, status }) => [id, status]));
    expect(jobs.map(({ deliveryId }) => statuses.get(deliveryId))).toEqual([
      'processed',
      'failed',
      'failed',
    ]);
    expect(await originals()).toHaveLength(3);
  });
});
