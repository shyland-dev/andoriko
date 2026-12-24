import type { MessageId } from '@andoriko/contracts';

import type { ReadMessage } from './read-message';

export const htmlKeyOf = (id: MessageId) => `messages/${id}/body.html`;
export const attachmentKeyOf = (id: MessageId, position: number) =>
  `messages/${id}/attachments/${position.toString()}`;

/** As chaves vêm do id da mensagem: repetir grava por cima, sem deixar sobras. */
export async function storeFiles(
  bucket: R2Bucket,
  id: MessageId,
  { html, attachments }: Pick<ReadMessage, 'html' | 'attachments'>,
): Promise<void> {
  if (html !== null) await bucket.put(htmlKeyOf(id), html);
  for (const [position, { content }] of attachments.entries()) {
    await bucket.put(attachmentKeyOf(id, position), content);
  }
}
