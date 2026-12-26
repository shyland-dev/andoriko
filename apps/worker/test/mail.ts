import type { MessageId } from '@andoriko/contracts';
import { createMessageBatch } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

import { newId } from '../src/ids';
import worker from '../src/index';
import { rawKeyOf } from '../src/modules/inbound/inbound.service';

export interface MailFields {
  id?: string;
  refs?: string;
  subject?: string;
  body?: string;
  extra?: string[];
}

export const mail = ({ id, refs, subject = 'Teste', body = 'Olá', extra = [] }: MailFields = {}) =>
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
export async function store(
  raw: string | Uint8Array,
  recipient = 'contato@example.com',
  id = newId(),
) {
  await env.RAW.put(rawKeyOf(id), raw, {
    customMetadata: { recipient, receivedAt: Date.now().toString() },
  });
  return id;
}

export async function process(deliveryId: string, bindings = env) {
  const batch = createMessageBatch('andoriko-inbound', [
    { id: 'aviso', timestamp: new Date(), attempts: 1, body: { deliveryId } },
  ]);
  await worker.queue(batch, bindings);
}

export async function receive(raw: string | Uint8Array, recipient?: string) {
  const id = await store(raw, recipient);
  await process(id);
  return id as MessageId;
}
