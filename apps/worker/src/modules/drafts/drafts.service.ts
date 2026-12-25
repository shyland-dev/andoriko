import {
  listBodyImages,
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

import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { notifyUser } from '../live/live.service';
import { findSourceAttachments } from '../messages/message-detail.repository';
import { queueMessage } from '../outbound/outbound.service';
import { draftFileKeyOf, removeDraftFile, removeDraftFiles } from './draft-files';
import {
  copyAttachments,
  deleteAttachment,
  deleteDraft,
  findDraft,
  findDraftAttachment,
  findDraftMessage,
  insertAttachment,
  insertDraft,
  listAttachments,
  listDrafts,
  updateDraft,
} from './drafts.repository';
import { quoteSource } from './quote-source';
import { contentIdOf, renderHtml, renderText } from './render-body';

export const draftNotFound = () => new HttpError(404, 'not_found', 'Rascunho não encontrado');
export const attachmentNotFound = () => new HttpError(404, 'not_found', 'Anexo não encontrado');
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
  const { source } = draft.content;
  return {
    ...draft,
    attachments: await listAttachments(env.DB, id),
    sourceAttachments:
      source === null ? [] : await findSourceAttachments(env.DB, userId, source.messageId),
  };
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

export async function removeDraft(
  env: Env,
  userId: UserId,
  id: DraftId,
  client?: string,
): Promise<void> {
  if (!(await deleteDraft(env.DB, userId, id))) throw draftNotFound();
  await removeDraftFiles(env.RAW, id);
  await notifyUser(env, userId, client);
}

export async function attachFile(
  env: Env,
  userId: UserId,
  draftId: DraftId,
  file: Omit<DraftAttachment, 'size'>,
  content: ArrayBuffer,
): Promise<DraftAttachment> {
  // Evita guardar o arquivo de quem não pode anexar.
  if ((await findDraft(env.DB, userId, draftId)) === undefined) throw draftNotFound();
  const { id } = file;
  const attachment = { ...file, size: content.byteLength };
  // A gravação anterior deu certo, mas a resposta se perdeu.
  const current = await findDraftAttachment(env.DB, userId, draftId, id);
  if (current !== undefined) return current;
  // O arquivo vem antes do registro: um anexo listado sempre existe.
  await env.RAW.put(draftFileKeyOf(draftId, id), content);
  if (await insertAttachment(env.DB, userId, draftId, attachment)) return attachment;
  await removeDraftFile(env.RAW, draftId, id);
  // O rascunho pode ter sido apagado enquanto o arquivo subia.
  if ((await findDraft(env.DB, userId, draftId)) === undefined) throw draftNotFound();
  throw tooLarge();
}

export async function readAttachment(
  env: Env,
  userId: UserId,
  draftId: DraftId,
  id: DraftAttachmentId,
): Promise<{ attachment: DraftAttachment; file: R2ObjectBody }> {
  const attachment = await findDraftAttachment(env.DB, userId, draftId, id);
  const file = attachment && (await env.RAW.get(draftFileKeyOf(draftId, id)));
  if (!attachment || !file) throw attachmentNotFound();
  return { attachment, file };
}

/** Leva os anexos para um rascunho que a pessoa separou de outro. */
export async function copyFiles(
  env: Env,
  userId: UserId,
  from: DraftId,
  to: DraftId,
): Promise<DraftAttachment[]> {
  const drafts = [await findDraft(env.DB, userId, from), await findDraft(env.DB, userId, to)];
  if (drafts.includes(undefined)) throw draftNotFound();
  const existing = await listAttachments(env.DB, to);
  if (existing.length > 0) return existing;
  // Os arquivos vêm antes do registro: um anexo listado sempre existe.
  for (const { id } of await listAttachments(env.DB, from)) {
    const file = await env.RAW.get(draftFileKeyOf(from, id));
    if (file === null) throw new HttpError(409, 'attachment_missing', 'Um anexo não existe mais');
    await env.RAW.put(draftFileKeyOf(to, id), file.body);
  }
  await copyAttachments(env.DB, from, to);
  return listAttachments(env.DB, to);
}

export async function detachFile(
  env: Env,
  userId: UserId,
  draftId: DraftId,
  id: DraftAttachmentId,
): Promise<void> {
  if (!(await deleteAttachment(env.DB, userId, draftId, id))) {
    throw attachmentNotFound();
  }
  await removeDraftFile(env.RAW, draftId, id);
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

/** Uma imagem que a pessoa tirou do corpo continua guardada, para o desfazer, mas não sai. */
async function readFiles(env: Env, id: DraftId, body: DraftContent['body']) {
  const images = new Set(listBodyImages(body));
  const attachments = await listAttachments(env.DB, id);
  const inline = new Set(attachments.filter((file) => file.isInline).map((file) => file.id));
  if ([...images].some((image) => !inline.has(image))) {
    throw new HttpError(409, 'attachment_missing', 'Uma imagem do corpo não existe mais');
  }
  return attachments
    .filter((file) => !file.isInline || images.has(file.id))
    .map(({ id: fileId, ...file }) => ({
      ...file,
      key: draftFileKeyOf(id, fileId),
      contentId: file.isInline ? contentIdOf(fileId) : null,
    }));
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
  const { from, recipients, subject, body, source } = draft.content;
  const people = readRecipients(recipients);
  const own = renderText(body);
  const quote = await quoteSource(env, user.id, source);
  const files = await readFiles(env, id, body);
  try {
    return await queueMessage(env, user, {
      from,
      recipients: people,
      subject,
      text: own + quote.text,
      html: renderHtml(body) + quote.html,
      // O resumo na lista é do que a pessoa escreveu, e não da citação.
      summary: own,
      files: [...files, ...quote.files],
      ...(quote.parent && { parent: quote.parent }),
      draftId: id,
    });
  } catch (error) {
    // Outro pedido igual pode ter chegado primeiro.
    const messageId = await findDraftMessage(env.DB, user.id, id);
    if (messageId === undefined) throw error;
    return messageId;
  }
}
