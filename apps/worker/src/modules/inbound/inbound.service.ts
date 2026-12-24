import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { newId } from '../../ids';
import { addressExists } from '../mailboxes/mailboxes.repository';
import { insertDelivery, markDeliveryFailed, type Delivery } from './inbound.repository';

/** A fila leva só o id: o limite dela é de 128 KB, e o original já está no R2. */
const jobSchema = z.strictObject({ deliveryId: z.uuid({ version: 'v7' }) });
export type InboundJob = z.infer<typeof jobSchema>;

/** Gravados junto do original, para ele poder ser recuperado mesmo sem a fila e sem o banco. */
const metadataSchema = z.object({ recipient: z.string(), receivedAt: z.coerce.number().int() });

const FAILED_QUEUE_SUFFIX = '-failed';

export const rawKeyOf = (deliveryId: string) => `inbound/${deliveryId}.eml`;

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
  if (!(await addressExists(env.DB, message.to))) {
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

async function readDelivery(env: Env, body: unknown): Promise<Delivery> {
  const { deliveryId } = jobSchema.parse(body);
  const object = await env.RAW.head(rawKeyOf(deliveryId));
  if (object === null) throw new Error('O original não está no R2');
  return {
    id: deliveryId,
    size: object.size,
    ...metadataSchema.parse(object.customMetadata),
  };
}

/** Atende a fila de entrada e a de falhas. Cada aviso é confirmado sozinho. */
export async function handleInboundBatch(batch: MessageBatch, env: Env): Promise<void> {
  const save = batch.queue.endsWith(FAILED_QUEUE_SUFFIX) ? markDeliveryFailed : insertDelivery;
  for (const job of batch.messages) {
    try {
      await save(env.DB, await readDelivery(env, job.body));
      job.ack();
    } catch (error) {
      console.error(`Falha no aviso ${job.id} de ${batch.queue}`, toLoggableError(error));
      job.retry();
    }
  }
}
