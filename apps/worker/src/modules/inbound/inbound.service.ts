import type { MessageId, ThreadId } from '@andoriko/contracts';
import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { newId } from '../../ids';
import { listFilters } from '../filters/filters.repository';
import { notifyMailboxes } from '../live/live.service';
import { findAcceptedMailbox, findMailboxByAddress } from '../mailboxes/mailboxes.repository';
import { storeFiles } from '../messages/message-files';
import {
  ARRIVED,
  findRelatedThreads,
  insertMessage,
  isDuplicate,
  isWaiting,
} from '../messages/messages.repository';
import { readMessage } from '../messages/read-message';
import { notifyDevices } from '../push/push.service';
import { findSpamReasons } from '../spam/spam.service';
import {
  findDeliveryStatus,
  insertDelivery,
  markDeliveryDuplicate,
  markDeliveryFailed,
  type Delivery,
} from './inbound.repository';

/** A fila leva só o id: o limite dela é de 128 KB, e o original já está no R2. */
const jobSchema = z.strictObject({ deliveryId: z.uuid({ version: 'v7' }) });
export type InboundJob = z.infer<typeof jobSchema>;

/** Gravados junto do original, para ele poder ser recuperado mesmo sem a fila e sem o banco. */
const metadataSchema = z.object({ recipient: z.string(), receivedAt: z.coerce.number().int() });

const FAILED_QUEUE_SUFFIX = '-failed';

export const RAW_PREFIX = 'inbound/';
export const rawKeyOf = (deliveryId: string) => `${RAW_PREFIX}${deliveryId}.eml`;

/**
 * Guarda o original e avisa a fila. Qualquer erro sobe de propósito: o Cloudflare responde com
 * falha temporária, e o servidor de quem enviou tenta de novo.
 */
export async function receiveEmail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  try {
    await storeEmail(message, env);
  } catch (error) {
    // O Cloudflare registra no log o que sai daqui.
    throw toLoggableError(error);
  }
}

async function storeEmail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  if ((await findMailboxByAddress(env.DB, message.to)) === undefined) {
    message.setReject('Address not found');
    return;
  }
  // Um id por tentativa: uma chave tirada da mensagem deixaria outra apagar a primeira.
  const deliveryId = newId();
  const raw = await new Response(message.raw).arrayBuffer();
  await env.RAW.put(rawKeyOf(deliveryId), raw, {
    httpMetadata: { contentType: 'message/rfc822' },
    customMetadata: {
      recipient: message.to.toLowerCase(),
      receivedAt: Date.now().toString(),
    },
  });
  await env.INBOUND.send({ deliveryId });
}

async function readDelivery(env: Env, deliveryId: string): Promise<Delivery> {
  const object = await env.RAW.head(rawKeyOf(deliveryId));
  if (object === null) throw new Error('O original não está no R2');
  return {
    id: deliveryId,
    size: object.size,
    ...metadataSchema.parse(object.customMetadata),
  };
}

/** Transforma o original em mensagem. Pode ser repetido depois de parar em qualquer ponto. */
async function processDelivery(env: Env, deliveryId: string): Promise<void> {
  const status = await findDeliveryStatus(env.DB, deliveryId);
  if (status === 'processed' || status === 'duplicate') return;
  const delivery = await readDelivery(env, deliveryId);
  await insertDelivery(env.DB, delivery);

  const mailboxId = await findAcceptedMailbox(env.DB, delivery.recipient);
  if (mailboxId === undefined) throw new Error('O endereço não existe mais');
  const original = await env.RAW.get(rawKeyOf(deliveryId));
  if (original === null) throw new Error('O original não está no R2');

  const content = await readMessage(await original.arrayBuffer(), delivery.recipient);
  if (content && (await isDuplicate(env.DB, deliveryId, content.fingerprint))) {
    await markDeliveryDuplicate(env.DB, deliveryId);
    await env.RAW.delete(rawKeyOf(deliveryId));
    return;
  }
  const id = deliveryId as MessageId;
  if (content) await storeFiles(env.RAW, id, content);
  const [oldest, ...mergedThreads] = content
    ? await findRelatedThreads(env.DB, mailboxId, content)
    : [];
  const threadId = oldest ?? (deliveryId as ThreadId);
  const { receivedAt, size } = delivery;
  const spamReasons = content && (await findSpamReasons(env.DB, mailboxId, content));
  const filters = spamReasons ? [] : await listFilters(env.DB, mailboxId);
  await insertMessage(
    env.DB,
    { id, mailboxId, threadId, mergedThreads, receivedAt, size },
    content,
    spamReasons ? { ...ARRIVED, folder: 'spam', spamReasons } : ARRIVED,
    filters,
  );
  await notifyMailboxes(env, [mailboxId]);
  // Chega em silêncio o que foi para o spam ou o que um filtro já tirou da frente.
  if (spamReasons || (filters.length > 0 && !(await isWaiting(env.DB, id)))) return;
  const sender = content ? content.from.name || content.from.address : '';
  await notifyDevices(env, { id, mailboxId, threadId, sender, subject: content?.subject ?? '' });
}

async function recordFailure(env: Env, deliveryId: string): Promise<void> {
  await markDeliveryFailed(env.DB, await readDelivery(env, deliveryId));
}

/** Atende a fila de entrada e a de falhas. Cada aviso é confirmado sozinho. */
export async function handleInboundBatch(batch: MessageBatch, env: Env): Promise<void> {
  const handle = batch.queue.endsWith(FAILED_QUEUE_SUFFIX) ? recordFailure : processDelivery;
  for (const job of batch.messages) {
    try {
      await handle(env, jobSchema.parse(job.body).deliveryId);
      job.ack();
    } catch (error) {
      console.error(`Falha no aviso ${job.id} de ${batch.queue}`, toLoggableError(error));
      job.retry();
    }
  }
}
