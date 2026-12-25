import {
  SHARED_FILE_DAYS,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftId,
} from '@andoriko/contracts';

import { loadConfig } from '../../config';
import { createLinkToken, isLinkToken } from '../../crypto/link-token';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { escapeHtml } from '../drafts/render-body';
import {
  findOpenFile,
  forgetFiles,
  listSharedFiles,
  listUnusedFiles,
  setExpiry,
  type StoredFile,
} from './shared-files.repository';

const DAY = 24 * 60 * 60 * 1_000;
/** Por passada do cron. O R2 apaga até mil de uma vez. */
const CLEANUP_BATCH = 500;

export const sharedKeyOf = ({ draftId, id }: StoredFile) => `shared/${draftId}/${id}`;
const subjectOf = (id: DraftAttachmentId) => `shared-file:${id}`;

/** Igual para o que venceu, o que não existe e o token errado, para não revelar a diferença. */
const linkNotFound = () => new HttpError(404, 'not_found', 'Link vencido ou inválido');

export async function openSharedFile(env: Env, id: DraftAttachmentId, token: string) {
  const { encryptionKey } = loadConfig(env);
  if (!(await isLinkToken(token, subjectOf(id), encryptionKey))) throw linkNotFound();
  const file = await findOpenFile(env.DB, id, Date.now());
  if (file === undefined) throw linkNotFound();
  return file;
}

export async function readSharedFile(env: Env, id: DraftAttachmentId, token: string) {
  const file = await openSharedFile(env, id, token);
  const object = await env.RAW.get(sharedKeyOf(file));
  if (object === null) throw linkNotFound();
  return { file, object };
}

function formatSize(size: number): string {
  const [value, unit] = size >= 1024 * 1024 ? [size / 1024 / 1024, 'MB'] : [size / 1024, 'KB'];
  return `${Math.ceil(value).toString()} ${unit}`;
}

/** A validade conta de quando a mensagem sai. Também monta a lista que vai no fim do texto. */
export async function shareFiles(
  env: Env,
  draftId: DraftId,
  heading: string,
  sendAt: number,
): Promise<{ text: string; html: string }> {
  const files = await listSharedFiles(env.DB, draftId);
  if (files.length === 0) return { text: '', html: '' };
  const { appUrl, encryptionKey } = loadConfig(env);
  await setExpiry(env.DB, draftId, sendAt + SHARED_FILE_DAYS * DAY);
  const links = await Promise.all(
    files.map(async ({ id, fileName, size }) => ({
      // Depois do `#`, o token não chega a nenhum log.
      url: `${appUrl}/file/${id}#${await createLinkToken(subjectOf(id), encryptionKey)}`,
      name: fileName || id,
      size: formatSize(size),
    })),
  );
  const items = links.map(
    ({ url, name, size }) => `<li><a href="${url}">${escapeHtml(name)}</a> (${size})</li>`,
  );
  return {
    text: [
      '',
      '',
      heading,
      ...links.map(({ url, name, size }) => `- ${name} (${size}): ${url}`),
    ].join('\n'),
    html: `<br><div>${escapeHtml(heading)}</div><ul>${items.join('')}</ul>`,
  };
}

async function remove(env: Env, files: StoredFile[]): Promise<void> {
  if (files.length === 0) return;
  // O registro sai por último: se o R2 falhar, a próxima passada tenta de novo.
  await env.RAW.delete(files.map(sharedKeyOf));
  await forgetFiles(env.DB, files);
}

/** Só chamar com o rascunho já apagado. Se falhar, o cron termina. */
export async function removeSharedFiles(env: Env, draftId: DraftId): Promise<void> {
  const files: DraftAttachment[] = await listSharedFiles(env.DB, draftId);
  await remove(
    env,
    files.map(({ id }) => ({ id, draftId })),
  );
}

export async function removeUnusedFiles(env: Env, now: number): Promise<void> {
  await remove(env, await listUnusedFiles(env.DB, now, CLEANUP_BATCH));
}
