import {
  messageIdSchema,
  type DraftId,
  type MessageId,
  type ThreadId,
  type User,
  type UserId,
} from '@andoriko/contracts';
import { clip, createSnippet } from '@andoriko/core';
import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { newId } from '../../ids';
import { notifyMailboxes } from '../live/live.service';
import { htmlKeyOf } from '../messages/message-files';
import { createCloudflareProvider } from './cloudflare-provider';
import {
  claimSending,
  deleteScheduled,
  findOwnSendStatus,
  findPending,
  findSendingMailbox,
  insertOutgoing,
  markNotSent,
  markSent,
  postponeSending,
  type OutgoingRecipient,
} from './outbound.repository';
import type { SendOutcome } from './send-provider';

const jobSchema = z.strictObject({ messageId: messageIdSchema });
export type OutboundJob = z.infer<typeof jobSchema>;

const SECOND = 1_000;
/** Prazo para desfazer. */
export const UNDO_DELAY = 10 * SECOND;
/** Limite da fila. */
const MAX_DELAY = 24 * 60 * 60;
/** A espera dobra a cada vez, começando em um minuto: no total, cerca de duas horas. */
const MAX_ATTEMPTS = 8;
const FIRST_RETRY = 60 * SECOND;
const RECORD_ATTEMPTS = 3;
/** Uma linha do D1 vai até 2 MB, e um caractere ocupa até 3 bytes. */
const MAX_TEXT = 500_000;

export interface OutgoingContent {
  /** Endereço de uma caixa que a pessoa acessa. */
  from: string;
  recipients: OutgoingRecipient[];
  subject: string;
  text: string;
  html?: string;
  /** Volta para a pessoa se ela desfizer o envio. */
  draftId?: DraftId;
}

/** Guarda a mensagem e marca a saída para depois do prazo de desfazer. */
export async function queueMessage(
  env: Env,
  user: Pick<User, 'id' | 'name'>,
  { from, recipients, subject, text, html, draftId }: OutgoingContent,
): Promise<MessageId> {
  const address = from.toLowerCase();
  const mailboxId = await findSendingMailbox(env.DB, user.id, address);
  if (mailboxId === undefined) {
    throw new HttpError(403, 'sender_not_allowed', 'Você não envia por este endereço');
  }
  const id = newId() as MessageId;
  if (html !== undefined) await env.RAW.put(htmlKeyOf(id), html);
  const createdAt = Date.now();
  await insertOutgoing(env.DB, {
    id,
    mailboxId,
    threadId: id as string as ThreadId,
    userId: user.id,
    from: { name: user.name, address },
    recipients,
    subject,
    text: clip(text, MAX_TEXT),
    snippet: createSnippet(text),
    size: new TextEncoder().encode(text + (html ?? '')).length,
    hasHtml: html !== undefined,
    draftId,
    createdAt,
    sendAt: createdAt + UNDO_DELAY,
  });
  try {
    await env.OUTBOUND.send({ messageId: id }, { delaySeconds: UNDO_DELAY / SECOND });
  } catch (error) {
    // Falhar aqui faria a pessoa enviar de novo. A mensagem está guardada, e o cron a põe na fila.
    console.error('Falha ao pôr na fila de envio', toLoggableError(error));
  }
  await notifyMailboxes(env, [mailboxId]);
  return id;
}

/** A mensagem já saiu do banco: um arquivo que sobra não aparece para ninguém. */
async function removeHtml(env: Env, id: MessageId): Promise<void> {
  try {
    await env.RAW.delete(htmlKeyOf(id));
  } catch (error) {
    console.error('Falha ao apagar o corpo de uma mensagem', toLoggableError(error));
  }
}

/** Só quem enviou desfaz, e só enquanto a mensagem não saiu. */
export async function undoMessage(
  env: Env,
  userId: UserId,
  id: MessageId,
  client?: string,
): Promise<void> {
  const mailboxId = await deleteScheduled(env.DB, userId, id);
  if (mailboxId !== undefined) {
    await notifyMailboxes(env, [mailboxId], client);
    await removeHtml(env, id);
    return;
  }
  if ((await findOwnSendStatus(env.DB, userId, id)) === undefined) {
    throw new HttpError(404, 'not_found', 'Mensagem não encontrada');
  }
  throw new HttpError(409, 'already_sent', 'A mensagem já saiu');
}

const toSeconds = (time: number) => Math.min(Math.ceil(time / SECOND), MAX_DELAY);

async function record(
  env: Env,
  id: MessageId,
  outcome: SendOutcome,
  attempts: number,
): Promise<number | undefined> {
  const now = Date.now();
  switch (outcome.status) {
    case 'sent':
      await markSent(env.DB, id, outcome.rfcId, now);
      return undefined;
    case 'postponed': {
      if (attempts >= MAX_ATTEMPTS) {
        await markNotSent(env.DB, id, 'failed', outcome.failure, now);
        return undefined;
      }
      const wait = FIRST_RETRY * 2 ** (attempts - 1);
      const { failure } = outcome;
      await postponeSending(env.DB, id, { failure, attempts, sendAt: now + wait }, now);
      return toSeconds(wait);
    }
    case 'failed':
      await markNotSent(env.DB, id, 'failed', outcome.failure, now);
      return undefined;
    case 'unknown':
      await markNotSent(env.DB, id, 'unknown', null, now);
      return undefined;
  }
}

/** O provedor já respondeu: perder a resposta por um erro passageiro do banco deixaria dúvida. */
async function recordSafely(...parameters: Parameters<typeof record>): Promise<number | undefined> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await record(...parameters);
    } catch (error) {
      if (attempt === RECORD_ATTEMPTS) throw error;
    }
  }
}

async function readHtml(env: Env, id: MessageId): Promise<string> {
  const stored = await env.RAW.get(htmlKeyOf(id));
  // Mandar só o texto perderia a formatação sem ninguém saber.
  if (stored === null) throw new Error('O corpo da mensagem não foi encontrado');
  return stored.text();
}

/**
 * Envia uma vez só. Se cair depois de `claimSending`, a mensagem fica em `sending`, nenhum outro
 * aviso a envia, e o cron a marca como `unknown`. Devolve em quantos segundos tentar de novo.
 */
async function sendMessage(env: Env, id: MessageId): Promise<number | undefined> {
  const message = await findPending(env.DB, id);
  if (message === undefined) return undefined;
  const now = Date.now();
  if (message.sendAt > now) return toSeconds(message.sendAt - now);
  const html = message.hasHtml ? await readHtml(env, id) : null;
  if (!(await claimSending(env.DB, id, now))) return undefined;

  const outcome = await createCloudflareProvider(env.EMAIL).send({ ...message, html });
  const delay = await recordSafely(env, id, outcome, message.attempts + 1);
  await notifyMailboxes(env, [message.mailboxId]);
  return delay;
}

/** Cada aviso é confirmado sozinho. */
export async function handleOutboundBatch(batch: MessageBatch, env: Env): Promise<void> {
  for (const job of batch.messages) {
    try {
      const delaySeconds = await sendMessage(env, jobSchema.parse(job.body).messageId);
      if (delaySeconds === undefined) job.ack();
      else job.retry({ delaySeconds });
    } catch (error) {
      console.error(`Falha no aviso ${job.id} de ${batch.queue}`, toLoggableError(error));
      job.retry();
    }
  }
}
