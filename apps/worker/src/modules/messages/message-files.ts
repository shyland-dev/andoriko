import type { MessageId } from '@andoriko/contracts';

import { toLoggableError } from '../../db/loggable-error';
import type { ReadMessage } from './read-message';

const prefixOf = (id: MessageId) => `messages/${id}/`;
export const htmlKeyOf = (id: MessageId) => `${prefixOf(id)}body.html`;
export const attachmentPrefixOf = (id: MessageId) => `${prefixOf(id)}attachments/`;
export const attachmentKeyOf = (id: MessageId, position: number) =>
  `${attachmentPrefixOf(id)}${position.toString()}`;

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

export async function listMessageFiles(bucket: R2Bucket, id: MessageId): Promise<string[]> {
  const { objects } = await bucket.list({ prefix: prefixOf(id) });
  return objects.map(({ key }) => key);
}

/** Só chamar com a mensagem fora do banco: um arquivo que sobra não aparece para ninguém. */
export async function removeMessageFiles(bucket: R2Bucket, id: MessageId): Promise<void> {
  try {
    const keys = await listMessageFiles(bucket, id);
    if (keys.length > 0) await bucket.delete(keys);
  } catch (error) {
    console.error('Falha ao apagar os arquivos de uma mensagem', toLoggableError(error));
  }
}
