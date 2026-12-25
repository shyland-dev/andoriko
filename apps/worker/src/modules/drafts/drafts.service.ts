import {
  type Draft,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftContent,
  type DraftId,
  type DraftList,
  type DraftSaveRequest,
  type UserId,
} from '@andoriko/contracts';
import { createSnippet } from '@andoriko/core';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { newId } from '../../ids';
import { notifyUser } from '../live/live.service';
import {
  deleteAttachment,
  deleteDraft,
  findDraft,
  insertAttachment,
  insertDraft,
  listAttachments,
  listDrafts,
  updateDraft,
} from './drafts.repository';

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
