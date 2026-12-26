import type { DraftAttachmentId, DraftId } from '@andoriko/contracts';

export const newAttachmentId = () => newDraftId() as string as DraftAttachmentId;

/** UUIDv7, como os ids do servidor: os primeiros 48 bits são a hora, e o resto é sorteado. */
export function newDraftId(): DraftId {
  const time = Date.now().toString(16).padStart(12, '0');
  // Do v4 vêm os bits aleatórios e a variante; só a versão muda.
  const random = crypto.randomUUID().slice(15);
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random}` as DraftId;
}
