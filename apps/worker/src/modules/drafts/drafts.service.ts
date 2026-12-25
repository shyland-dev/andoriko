import {
  MAX_RECIPIENTS,
  recipientAddressSchema,
  type Draft,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftContent,
  type DraftId,
  type DraftList,
  type DraftSaveRequest,
  type MessageId,
  type User,
  type UserId,
} from '@andoriko/contracts';
import { createSnippet } from '@andoriko/core';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { newId } from '../../ids';
import { notifyUser } from '../live/live.service';
import { queueMessage } from '../outbound/outbound.service';
import {
  deleteAttachment,
  deleteDraft,
  findDraft,
  findDraftMessage,
  insertAttachment,
  insertDraft,
  listAttachments,
  listDrafts,
  updateDraft,
} from './drafts.repository';
import { renderHtml, renderText } from './render-body';

const prefixOf = (id: DraftId) => `drafts/${id}/`;
const keyOf = (id: DraftId, attachmentId: DraftAttachmentId) => `${prefixOf(id)}${attachmentId}`;

export const draftNotFound = () => new HttpError(404, 'not_found', 'Rascunho não encontrado');
const tooLarge = () => new HttpError(413, 'attachments_too_large', 'Os anexos passam do limite');

/** Os dois passam pelo mesmo schema, que fixa a ordem dos campos. */
const isSame = (a: DraftContent, b: DraftContent) => JSON.stringify(a) === JSON.stringify(b);

/** Devolve a revisão gravada. */
export async function saveDraft(
  env: Env,
  userId: UserId,
  id: DraftId,
  { revision, content }: DraftSaveRequest,
  client?: string,
): Promise<number> {
  const now = Date.now();
  if (revision === 0) {
    if (await insertDraft(env.DB, userId, id, content, now)) {
      await notifyUser(env, userId, client);
      return 1;
    }
  } else {
    const saved = await updateDraft(env.DB, userId, id, revision, content, now);
    if (saved !== undefined) return saved;
  }
  const current = await findDraft(env.DB, userId, id);
  if (current === undefined) {
    if (revision > 0) throw draftNotFound();
    throw new HttpError(409, 'too_many_drafts', 'Limite de rascunhos atingido');
  }
  // A gravação anterior deu certo, mas a resposta se perdeu.
  if (current.revision === revision + 1 && isSame(current.content, content)) {
    return current.revision;
  }
  throw new HttpError(409, 'draft_changed', 'O rascunho mudou em outra aba');
}

export async function readDraft(env: Env, userId: UserId, id: DraftId): Promise<Draft> {
  const draft = await findDraft(env.DB, userId, id);
  if (draft === undefined) throw draftNotFound();
  return { ...draft, attachments: await listAttachments(env.DB, id) };
}

export async function readDrafts(env: Env, userId: UserId): Promise<DraftList> {
  const rows = await listDrafts(env.DB, userId);
  return {
    drafts: rows.map(({ recipients, text, ...row }) => ({
      ...row,
      people: recipients.map(({ name, address }) => name || address),
      snippet: createSnippet(text),
    })),
  };
}

/** O rascunho já saiu do banco: um arquivo que sobra não aparece para ninguém. */
async function removeFiles(env: Env, find: () => Promise<string[]>): Promise<void> {
  try {
    const keys = await find();
    if (keys.length > 0) await env.RAW.delete(keys);
  } catch (error) {
    console.error('Falha ao apagar arquivos de um rascunho', toLoggableError(error));
  }
}

export async function removeDraft(
  env: Env,
  userId: UserId,
  id: DraftId,
  client?: string,
): Promise<void> {
  if (!(await deleteDraft(env.DB, userId, id))) throw draftNotFound();
  await removeFiles(env, async () => {
    const { objects } = await env.RAW.list({ prefix: prefixOf(id) });
    return objects.map(({ key }) => key);
  });
  await notifyUser(env, userId, client);
}

export async function attachFile(
  env: Env,
  userId: UserId,
  draftId: DraftId,
  file: Pick<DraftAttachment, 'fileName' | 'contentType'>,
  content: ArrayBuffer,
): Promise<DraftAttachment> {
  // Evita guardar o arquivo de quem não pode anexar.
  if ((await findDraft(env.DB, userId, draftId)) === undefined) throw draftNotFound();
  const id = newId() as DraftAttachmentId;
  const attachment = { id, ...file, size: content.byteLength };
  // O arquivo vem antes do registro: um anexo listado sempre existe.
  await env.RAW.put(keyOf(draftId, id), content);
  if (await insertAttachment(env.DB, userId, draftId, attachment)) return attachment;
  await removeFiles(env, () => Promise.resolve([keyOf(draftId, id)]));
  // O rascunho pode ter sido apagado enquanto o arquivo subia.
  if ((await findDraft(env.DB, userId, draftId)) === undefined) throw draftNotFound();
  throw tooLarge();
}

export async function detachFile(
  env: Env,
  userId: UserId,
  draftId: DraftId,
  id: DraftAttachmentId,
): Promise<void> {
  if (!(await deleteAttachment(env.DB, userId, draftId, id))) {
    throw new HttpError(404, 'not_found', 'Anexo não encontrado');
  }
  await removeFiles(env, () => Promise.resolve([keyOf(draftId, id)]));
}

/** Um endereço repetido recebe uma vez, no campo mais visível. */
function readRecipients(recipients: DraftContent['recipients']): DraftContent['recipients'] {
  const found = new Map<string, DraftContent['recipients'][number]>();
  for (const kind of ['to', 'cc', 'bcc'] as const) {
    for (const recipient of recipients.filter((item) => item.kind === kind)) {
      const address = recipient.address.trim();
      if (!recipientAddressSchema.safeParse(address).success) {
        throw new HttpError(400, 'invalid_recipients', 'Há um destinatário inválido');
      }
      const key = address.toLowerCase();
      if (!found.has(key)) found.set(key, { ...recipient, address });
    }
  }
  if (found.size === 0) throw new HttpError(400, 'no_recipients', 'Falta o destinatário');
  if (found.size > MAX_RECIPIENTS) {
    throw new HttpError(400, 'too_many_recipients', 'Destinatários demais');
  }
  return [...found.values()];
}

/**
 * Põe o rascunho na fila de envio. Repetir o pedido, por causa de uma resposta perdida, devolve a
 * mesma mensagem.
 */
export async function sendDraft(
  env: Env,
  user: Pick<User, 'id' | 'name'>,
  id: DraftId,
  revision: number,
): Promise<MessageId> {
  const draft = await findDraft(env.DB, user.id, id);
  if (draft === undefined) {
    const messageId = await findDraftMessage(env.DB, user.id, id);
    if (messageId === undefined) throw draftNotFound();
    return messageId;
  }
  if (draft.revision !== revision) {
    throw new HttpError(409, 'draft_changed', 'O rascunho mudou em outra aba');
  }
  // Os anexos ainda não entram na mensagem: sair sem eles seria pior do que não sair.
  if ((await listAttachments(env.DB, id)).length > 0) {
    throw new HttpError(409, 'attachments_not_supported', 'Ainda não é possível enviar anexos');
  }
  const { from, recipients, subject, body } = draft.content;
  try {
    return await queueMessage(env, user, {
      from,
      recipients: readRecipients(recipients),
      subject,
      text: renderText(body),
      html: renderHtml(body),
      draftId: id,
    });
  } catch (error) {
    // Outro pedido igual pode ter chegado primeiro.
    const messageId = await findDraftMessage(env.DB, user.id, id);
    if (messageId === undefined) throw error;
    return messageId;
  }
}
