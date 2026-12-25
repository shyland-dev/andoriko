import type { DraftAttachmentId, DraftId } from '@andoriko/contracts';

import { toLoggableError } from '../../db/loggable-error';

const prefixOf = (id: DraftId) => `drafts/${id}/`;
export const draftFileKeyOf = (id: DraftId, attachmentId: DraftAttachmentId) =>
  `${prefixOf(id)}${attachmentId}`;

/** Só chamar com o registro já fora do banco: um arquivo que sobra não aparece para ninguém. */
async function remove(bucket: R2Bucket, find: () => Promise<string[]>): Promise<void> {
  try {
    const keys = await find();
    if (keys.length > 0) await bucket.delete(keys);
  } catch (error) {
    console.error('Falha ao apagar arquivos de um rascunho', toLoggableError(error));
  }
}

export const removeDraftFile = (
  bucket: R2Bucket,
  id: DraftId,
  attachmentId: DraftAttachmentId,
): Promise<void> => remove(bucket, () => Promise.resolve([draftFileKeyOf(id, attachmentId)]));

export const removeDraftFiles = (bucket: R2Bucket, id: DraftId): Promise<void> =>
  remove(bucket, async () => {
    const { objects } = await bucket.list({ prefix: prefixOf(id) });
    return objects.map(({ key }) => key);
  });
