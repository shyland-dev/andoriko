import type { MessageId } from '@andoriko/contracts';
import { createMessageBatch, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetDatabase } from '../../../test/api';
import worker from '../../index';
import { newId } from '../../ids';
import { rawKeyOf, type InboundJob } from '../inbound/inbound.service';
import { attachmentKeyOf, htmlKeyOf } from './message-files';

const HOUR = 3_600_000;

interface Fields {
  id?: string;
  refs?: string;
  subject?: string;
  body?: string;
  extra?: string[];
}

const mail = ({ id, refs, subject = 'Teste', body = 'Olá', extra = [] }: Fields = {}) =>
  [
    'From: =?utf-8?q?Jo=C3=A3o?= <Joao@example.org>',
    'To: contato@example.com, B <b@example.com>',
    `Subject: ${subject}`,
    'Date: Thu, 24 Dec 2026 12:00:00 -0300',
    ...(id ? [`Message-ID: <${id}>`] : []),
    ...(refs ? [`References: ${refs}`] : []),
    ...extra,
    ...(extra.some((line) => line.startsWith('Content-Type'))
      ? []
      : ['Content-Type: text/plain; charset=utf-8']),
    '',
    body,
  ].join('\r\n');

/** Guarda o original como o `email()` faz, sem avisar a fila. */
async function store(raw: string | Uint8Array, recipient = 'contato@example.com', id = newId()) {
  await env.RAW.put(rawKeyOf(id), raw, {
    customMetadata: { recipient, receivedAt: Date.now().toString() },
  });
  return id;
}

async function process(deliveryId: string) {
  const batch = createMessageBatch('andoriko-inbound', [
    { id: 'aviso', timestamp: new Date(), attempts: 1, body: { deliveryId } },
  ]);
  await worker.queue(batch, env);
}

async function receive(raw: string | Uint8Array, recipient?: string) {
  const id = await store(raw, recipient);
  await process(id);
  return id as MessageId;
}

const rows = async (query: string, ...values: unknown[]) =>
  (
    await env.DB.prepare(query)
      .bind(...values)
      .all()
  ).results;
const search = async (term: string) =>
  (
    await rows(
      'SELECT id FROM messages WHERE seq IN (SELECT rowid FROM message_search WHERE message_search MATCH ?)',
      term,
    )
  ).map(({ id }) => id);
const threadCount = async () => (await rows('SELECT DISTINCT thread_id FROM messages')).length;

beforeEach(async () => {
  await resetDatabase();
  const { objects } = await env.RAW.list();
  if (objects.length > 0) await env.RAW.delete(objects.map(({ key }) => key));
  await env.DB.batch(
    [
      "INSERT INTO mailboxes (id, name, created_at) VALUES ('caixa', 'Contato', 0), ('outra', 'Outra', 0)",
      "INSERT INTO addresses (address, mailbox_id) VALUES ('contato@example.com', 'caixa'), ('outra@example.com', 'outra')",
    ].map((sql) => env.DB.prepare(sql)),
  );
});

describe('leitura', () => {
  it('grava cabeçalhos, destinatários e autenticação', async () => {
    const id = await receive(
      mail({
        id: '1@a',
        extra: [
          'Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=fail',
          'Authentication-Results: mx.cloudflare.net; dmarc=pass',
        ],
      }),
    );
    expect(await rows('SELECT * FROM messages')).toEqual([
      expect.objectContaining({
        id,
        thread_id: id,
        mailbox_id: 'caixa',
        folder: 'inbox',
        rfc_id: '1@a',
        from_name: 'João',
        from_address: 'joao@example.org',
        snippet: 'Olá',
        sent_at: Date.UTC(2026, 11, 24, 15),
        is_read: 0,
        spf: 'pass',
        dkim: 'pass',
        dmarc: 'fail',
      }),
    ]);
    expect(await rows('SELECT kind, name, address FROM message_recipients')).toEqual([
      { kind: 'to', name: '', address: 'contato@example.com' },
      { kind: 'to', name: 'B', address: 'b@example.com' },
    ]);
  });

  it('guarda HTML e anexos no R2, com o nome do anexo limpo', async () => {
    const id = await receive(
      mail({
        extra: ['Content-Type: multipart/mixed; boundary=b'],
        body: [
          '--b',
          'Content-Type: text/html; charset=utf-8',
          '',
          '<p>S&oacute; <b>HTML</b></p>',
          '--b',
          'Content-Type: image/png; name="../foto.png"',
          'Content-Disposition: inline',
          'Content-ID: <img>',
          'Content-Transfer-Encoding: base64',
          '',
          'aGk=',
          '--b',
          'Content-Type: message/rfc822',
          '',
          'Subject: encaminhada',
          '',
          'segredo',
          '--b--',
        ].join('\r\n'),
      }),
    );
    expect(await rows('SELECT snippet, has_html FROM messages')).toEqual([
      { snippet: 'Só HTML', has_html: 1 },
    ]);
    expect(await (await env.RAW.get(htmlKeyOf(id)))?.text()).toContain('<b>HTML</b>');
    expect(await (await env.RAW.get(attachmentKeyOf(id, 0)))?.text()).toBe('hi');
    expect(
      await rows('SELECT position, file_name, content_id, is_inline, size FROM attachments'),
    ).toEqual([
      { position: 0, file_name: '.._foto.png', content_id: 'img', is_inline: 1, size: 2 },
      expect.objectContaining({ position: 1, is_inline: 0 }),
    ]);
  });

  it('uma mensagem ilegível aparece mesmo assim, com o original guardado', async () => {
    const id = await receive('X: a\r\n'.repeat(400_000));
    expect(await rows('SELECT id, is_unreadable FROM messages')).toEqual([
      { id, is_unreadable: 1 },
    ]);
    expect(await env.RAW.head(rawKeyOf(id))).not.toBeNull();
    expect(await rows('SELECT status FROM inbound_deliveries')).toEqual([{ status: 'processed' }]);
  });

  it('aceita mais destinatários e referências do que o limite de parâmetros do D1', async () => {
    const to = Array.from({ length: 300 }, (_, index) => `p${index.toString()}@example.com`);
    const refs = to.map((address) => `<${address}>`).join(' ');
    await receive(mail({ refs, extra: [`Cc: ${to.join(', ')}`] }));
    expect(await rows('SELECT count(*) AS total FROM message_recipients')).toEqual([
      { total: 302 },
    ]);
    expect(await rows('SELECT count(*) AS total FROM message_references')).toEqual([
      { total: 100 },
    ]);
  });

  it('lê uma mensagem no tamanho máximo, de 25 MiB', async () => {
    const line = `${'QUFB'.repeat(19)}\r\n`;
    const id = await receive(
      mail({
        extra: ['Content-Type: application/pdf; name=a.pdf', 'Content-Transfer-Encoding: base64'],
        body: line.repeat(Math.floor((25 * 1024 * 1024 - 1_000) / line.length)),
      }),
    );
    const [file] = await rows('SELECT size FROM attachments');
    expect(file?.size).toBeGreaterThan(18 * 1024 * 1024);
    expect((await env.RAW.head(attachmentKeyOf(id, 0)))?.size).toBe(file?.size);
  });

  it('corta um texto enorme sem perder a mensagem', async () => {
    await receive(mail({ body: 'ação '.repeat(300_000) }));
    expect(await rows('SELECT length(text) AS size, is_truncated FROM messages')).toEqual([
      { size: 500_000, is_truncated: 1 },
    ]);
  });
});

describe('duplicadas', () => {
  it('a mesma mensagem com outro trânsito fica uma só, e a sobra sai do R2', async () => {
    const first = await receive(mail({ id: '1@a', extra: ['Received: caminho 1'] }));
    const second = await receive(mail({ id: '1@a', extra: ['Received: caminho 2'] }));
    expect(await rows('SELECT id FROM messages')).toEqual([{ id: first }]);
    expect(await env.RAW.head(rawKeyOf(second))).toBeNull();
    expect(await env.RAW.head(rawKeyOf(first))).not.toBeNull();
    await process(second);
    expect(await rows('SELECT status FROM inbound_deliveries ORDER BY id')).toEqual([
      { status: 'processed' },
      { status: 'duplicate' },
    ]);
  });

  it('guarda as duas quando o conteúdo ou o destinatário muda', async () => {
    await receive(mail({ id: '1@a' }));
    await receive(mail({ id: '1@a', body: 'Outro texto' }));
    await receive(mail({ id: '1@a' }), 'outra@example.com');
    expect(await rows('SELECT id FROM messages')).toHaveLength(3);
  });

  it('processar o mesmo aviso duas vezes não muda nada', async () => {
    const id = await receive(mail());
    await process(id);
    expect(await rows('SELECT id FROM messages')).toHaveLength(1);
  });
});

describe('conversas', () => {
  it('junta a resposta, em qualquer ordem de chegada', async () => {
    await receive(mail({ id: '2@a', refs: '<1@a>' }));
    await receive(mail({ id: '1@a' }));
    await receive(mail({ id: '3@a', refs: '<1@a> <2@a>' }));
    expect(await threadCount()).toBe(1);
  });

  it('une duas conversas quando chega a mensagem que as liga', async () => {
    await receive(mail({ id: '1@a' }));
    await receive(mail({ id: '3@a', refs: '<2@a>' }));
    expect(await threadCount()).toBe(2);
    await receive(mail({ id: '2@a', refs: '<1@a>' }));
    expect(await threadCount()).toBe(1);
  });

  it('não junta pelo assunto nem entre caixas', async () => {
    await receive(mail({ id: '1@a' }));
    await receive(mail({ id: '9@a' }));
    await receive(mail({ id: '2@a', refs: '<1@a>' }), 'outra@example.com');
    expect(await threadCount()).toBe(3);
  });
});

describe('índice de busca', () => {
  it('acha sem acento, por prefixo, remetente e anexo', async () => {
    const id = await receive(mail({ subject: 'Reuniao', body: 'Revisão do contrato' }));
    for (const term of ['revisao', 'contr*', 'subject:reunião', 'people:joao']) {
      expect(await search(term)).toEqual([id]);
    }
    expect(await search('ausente')).toEqual([]);
  });

  it('apagar a mensagem tira do índice', async () => {
    await receive(mail({ body: 'contrato' }));
    await env.DB.prepare("DELETE FROM mailboxes WHERE id = 'caixa'").run();
    expect(
      await rows("SELECT rowid FROM message_search WHERE message_search MATCH 'contrato'"),
    ).toEqual([]);
  });
});

describe('recuperação', () => {
  async function recover(now: number) {
    const jobs: InboundJob[] = [];
    const sendBatch = (batch: MessageSendRequest<InboundJob>[]) => {
      jobs.push(...batch.map(({ body }) => body));
      return Promise.resolve();
    };
    const controller = createScheduledController({ scheduledTime: new Date(now) });
    await worker.scheduled(controller, {
      ...env,
      INBOUND: { sendBatch } as unknown as Queue<InboundJob>,
    });
    return jobs.map(({ deliveryId }) => deliveryId);
  }

  it('devolve o original sem registro e a entrega parada, e deixa o resto', async () => {
    const lost = await store(mail({ id: '1@a' }));
    const stuck = await store(mail({ id: '2@a' }));
    await env.DB.prepare(
      "INSERT INTO inbound_deliveries (id, recipient, size, received_at, status) VALUES (?, 'x', 1, ?, 'pending')",
    )
      .bind(stuck, Date.now())
      .run();
    await receive(mail({ id: '3@a' }));
    expect(await recover(Date.now())).toEqual([]);
    expect((await recover(Date.now() + HOUR)).sort()).toEqual([lost, stuck].sort());
  });

  it('passa de uma página do R2 e do limite da fila', async () => {
    const ids = Array.from({ length: 1_100 }, () => newId());
    await Promise.all(ids.map((id) => env.RAW.put(rawKeyOf(id), 'x')));
    expect(new Set(await recover(Date.now() + HOUR))).toEqual(new Set(ids));
  });
});
