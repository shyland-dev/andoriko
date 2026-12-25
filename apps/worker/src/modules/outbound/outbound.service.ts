import {
  MAX_ATTACHMENTS_SIZE,
  MAX_SCHEDULE_DAYS,
  messageIdSchema,
  type DraftId,
  type MailboxId,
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
import { removeDraftFiles } from '../drafts/draft-files';
import { attachmentKeyOf, htmlKeyOf, removeMessageFiles } from '../messages/message-files';
import { findRelatedThreads } from '../messages/messages.repository';
import {
  claimSending,
  deleteUnsent,
  findOwnSendStatus,
  findPending,
  findSendingMailbox,
  insertOutgoing,
  markNotSent,
  markSent,
  postponeSending,
  requestSending,
  type OutgoingRecipient,
  type PendingFile,
} from './outbound.repository';
import { openProvider } from './open-provider';
import type { OutgoingAttachment, SendOutcome } from './send-provider';

const jobSchema = z.strictObject({ messageId: messageIdSchema });
export type OutboundJob = z.infer<typeof jobSchema>;

const SECOND = 1_000;
/** Prazo para desfazer. */
export const UNDO_DELAY = 10 * SECOND;
/**
 * Até onde cada passada do cron olha. É mais do que o intervalo entre duas, para uma passada
 * atrasada não atrasar os envios.
 */
export const QUEUE_AHEAD = 20 * 60 * SECOND;
const MAX_SCHEDULE = MAX_SCHEDULE_DAYS * 24 * 60 * 60 * SECOND;
/** Limite da fila. */
const MAX_DELAY = 24 * 60 * 60;
/** A espera dobra a cada vez, começando em um minuto: no total, cerca de duas horas. */
const MAX_ATTEMPTS = 8;
const FIRST_RETRY = 60 * SECOND;
const RECORD_ATTEMPTS = 3;
/** Uma linha do D1 vai até 2 MB, e um caractere ocupa até 3 bytes. */
const MAX_TEXT = 500_000;

/**
 * O provedor aceita 25 MiB já codificados, e codificar aumenta tudo em 37%. A sobra acima do limite
 * dos anexos é para o texto.
 */
const MAX_SIZE = MAX_ATTACHMENTS_SIZE + 256 * 1024;
const MAX_REFERENCES = 100;
/** Em um cabeçalho, outro caractere faria o provedor recusar a mensagem inteira. */
const HEADER_SAFE = /^[\x21-\x7e]+$/;

/** Um arquivo que já está no R2 e é copiado para a mensagem. */
export interface OutgoingFile extends Omit<PendingFile, 'position'> {
  key: string;
}

/** A mensagem que esta continua. */
export interface ParentMessage {
  mailboxId: MailboxId;
  threadId: ThreadId;
  /** Da mais antiga à mais próxima, que é a própria. */
  references: string[];
}

export interface OutgoingContent {
  /** Endereço de uma caixa que a pessoa acessa. */
  from: string;
  recipients: OutgoingRecipient[];
  subject: string;
  text: string;
  html?: string;
  /** De onde sai o resumo da lista. Sem ele, do texto. */
  summary?: string;
  files?: OutgoingFile[];
  parent?: ParentMessage;
  /** Volta para a pessoa se ela desfizer o envio. */
  draftId?: DraftId;
  /** Quando sair. Sem ele, sai assim que acabar o prazo de desfazer. */
  sendAt?: number;
}

async function findThread(
  env: Env,
  mailboxId: MailboxId,
  { mailboxId: parentMailboxId, threadId, references }: ParentMessage,
): Promise<ThreadId | undefined> {
  if (mailboxId === parentMailboxId) return threadId;
  // Quem responde por outra caixa continua a conversa que ela já tiver.
  return (await findRelatedThreads(env.DB, mailboxId, { rfcId: null, references }))[0];
}

async function copyFiles(env: Env, id: MessageId, files: OutgoingFile[]): Promise<void> {
  for (const [position, { key }] of files.entries()) {
    const file = await env.RAW.get(key);
    // Sair sem o anexo seria pior do que não sair.
    if (file === null) throw new HttpError(409, 'attachment_missing', 'Um anexo não existe mais');
    await env.RAW.put(attachmentKeyOf(id, position), file.body);
  }
}

async function enqueue(env: Env, messageId: MessageId, delay: number): Promise<void> {
  try {
    await env.OUTBOUND.send({ messageId }, { delaySeconds: Math.ceil(delay / SECOND) });
  } catch (error) {
    // Falhar aqui faria a pessoa enviar de novo. A mensagem está guardada, e o cron a põe na fila.
    console.error('Falha ao pôr na fila de envio', toLoggableError(error));
  }
}

/** Guarda a mensagem e marca a saída, na hora pedida ou depois do prazo de desfazer. */
export async function queueMessage(
  env: Env,
  user: Pick<User, 'id' | 'name'>,
  content: OutgoingContent,
): Promise<MessageId> {
  const { from, recipients, subject, text, html, files = [], parent, draftId } = content;
  const address = from.toLowerCase();
  const mailboxId = await findSendingMailbox(env.DB, user.id, address);
  if (mailboxId === undefined) {
    throw new HttpError(403, 'sender_not_allowed', 'Você não envia por este endereço');
  }
  const size = files.reduce(
    (total, file) => total + file.size,
    new TextEncoder().encode(text + (html ?? '')).length,
  );
  if (size > MAX_SIZE) {
    throw new HttpError(413, 'attachments_too_large', 'A mensagem passa do limite');
  }
  const createdAt = Date.now();
  const sendAt = Math.max(content.sendAt ?? 0, createdAt + UNDO_DELAY);
  const isScheduled = content.sendAt !== undefined;
  if ((content.sendAt ?? createdAt) < createdAt || sendAt > createdAt + MAX_SCHEDULE) {
    throw new HttpError(400, 'invalid_send_time', 'Não dá para agendar para esta hora');
  }
  const id = newId() as MessageId;
  const threadId = parent && (await findThread(env, mailboxId, parent));
  try {
    if (html !== undefined) await env.RAW.put(htmlKeyOf(id), html);
    await copyFiles(env, id, files);
    await insertOutgoing(env.DB, {
      id,
      mailboxId,
      threadId: threadId ?? (id as string as ThreadId),
      userId: user.id,
      from: { name: user.name, address },
      recipients,
      subject,
      text: clip(text, MAX_TEXT),
      snippet: createSnippet(content.summary?.trim() ? content.summary : text),
      size,
      hasHtml: html !== undefined,
      files,
      references: (parent?.references ?? [])
        .filter((reference) => HEADER_SAFE.test(reference))
        .slice(-MAX_REFERENCES),
      draftId,
      createdAt,
      sendAt,
      isScheduled,
    });
  } catch (error) {
    await removeMessageFiles(env.RAW, id);
    throw error;
  }
  // A fila guarda um aviso por no máximo um dia: o que sai mais tarde fica com o cron.
  if (sendAt - createdAt <= QUEUE_AHEAD) await enqueue(env, id, sendAt - createdAt);
  await notifyMailboxes(env, [mailboxId]);
  return id;
}

async function explainRefusal(env: Env, userId: UserId, id: MessageId): Promise<HttpError> {
  return (await findOwnSendStatus(env.DB, userId, id)) === undefined
    ? new HttpError(404, 'not_found', 'Mensagem não encontrada')
    : new HttpError(409, 'already_sent', 'A mensagem já saiu');
}

/** Envia na hora o que estava agendado, ou tenta de novo o que não saiu. Só para quem enviou. */
export async function sendNow(env: Env, userId: UserId, id: MessageId): Promise<void> {
  const mailboxId = await requestSending(env.DB, userId, id, Date.now());
  if (mailboxId === undefined) throw await explainRefusal(env, userId, id);
  await enqueue(env, id, 0);
  await notifyMailboxes(env, [mailboxId]);
}

/** Só quem enviou desfaz, e só enquanto a mensagem não saiu. */
export async function undoMessage(
  env: Env,
  userId: UserId,
  id: MessageId,
  client?: string,
): Promise<void> {
  const mailboxId = await deleteUnsent(env.DB, userId, id);
  if (mailboxId !== undefined) {
    await notifyMailboxes(env, [mailboxId], client);
    await removeMessageFiles(env.RAW, id);
    return;
  }
  throw await explainRefusal(env, userId, id);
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
    case 'sent': {
      const draftId = await markSent(env.DB, id, outcome.rfcId, now);
      if (draftId !== undefined) await removeDraftFiles(env.RAW, draftId);
      return undefined;
    }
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

/**
 * Só com assunto ou anexo, a mensagem não tem corpo, e o Cloudflare a recusa. Uma linha em branco
 * não aparece para quem recebe.
 */
function fillBody(text: string, html: string | null): { text: string; html: string | null } {
  if (html) return { text, html };
  return { text: text || '\n', html: null };
}

async function readHtml(env: Env, id: MessageId): Promise<string> {
  const stored = await env.RAW.get(htmlKeyOf(id));
  // Mandar só o texto perderia a formatação sem ninguém saber.
  if (stored === null) throw new Error('O corpo da mensagem não foi encontrado');
  return stored.text();
}

async function readFiles(
  env: Env,
  id: MessageId,
  files: PendingFile[],
): Promise<OutgoingAttachment[]> {
  const read: OutgoingAttachment[] = [];
  for (const { position, ...file } of files) {
    const stored = await env.RAW.get(attachmentKeyOf(id, position));
    if (stored === null) throw new Error('Um anexo da mensagem não foi encontrado');
    read.push({
      ...file,
      fileName: file.fileName || `attachment-${(position + 1).toString()}`,
      content: await stored.arrayBuffer(),
    });
  }
  return read;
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
  const attachments = await readFiles(env, id, message.files);
  const provider = await openProvider(env, message.from.address);
  if (!(await claimSending(env.DB, id, now))) return undefined;

  const body = fillBody(message.text, html);
  const outcome = await provider.send({ ...message, id, ...body, attachments });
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
