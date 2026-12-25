import type {
  ImportFolder,
  ImportResult,
  MailboxId,
  MessageId,
  ThreadId,
} from '@andoriko/contracts';

import type { Env } from '../../env';
import { newId } from '../../ids';
import { rawKeyOf } from '../inbound/inbound.service';
import { removeMessageFiles, storeFiles } from '../messages/message-files';
import {
  findRelatedThreads,
  insertMessage,
  isDuplicate,
  type MessageState,
} from '../messages/messages.repository';
import { readMessage, type ReadMessage } from '../messages/read-message';
import { isInMailbox, isOwnAddress, registerImport, removeImport } from './import.repository';
import { readLabels, type LabelKind } from './read-labels';

/** Uma mensagem pode ter mais de um. Vale o primeiro desta ordem. */
const FOLDERS = ['trash', 'spam', 'inbox', 'sent', 'archive'] as const satisfies LabelKind[];

async function chooseState(
  env: Env,
  mailboxId: MailboxId,
  labels: Set<LabelKind> | undefined,
  { from }: ReadMessage,
  fallback: ImportFolder,
): Promise<MessageState> {
  if (labels === undefined) {
    const isOwn = await isOwnAddress(env.DB, mailboxId, from.address);
    return { folder: isOwn ? 'sent' : fallback, isRead: true, isStarred: false };
  }
  return {
    folder: FOLDERS.find((folder) => labels.has(folder)) ?? 'archive',
    isRead: !labels.has('unread'),
    isStarred: labels.has('starred'),
  };
}

/** Devolve vazio se a mensagem não pode ser lida. Repetir não duplica. */
export async function importMessage(
  env: Env,
  mailboxId: MailboxId,
  bytes: ArrayBuffer,
  folder: ImportFolder,
): Promise<ImportResult['outcome'] | undefined> {
  const labels = readLabels(bytes);
  if (labels?.has('draft')) return 'draft';
  const recipient = `import:${mailboxId}`;
  const read = await readMessage(bytes, recipient);
  if (read === undefined) return undefined;
  // Quem escreveu a mensagem poderia ter posto um resultado falso: só vale o que chega por aqui.
  const content: ReadMessage = { ...read, spf: 'none', dkim: 'none', dmarc: 'none' };
  const id = newId() as MessageId;
  const isRepeated = () => isDuplicate(env.DB, id, content.fingerprint);
  if ((await isInMailbox(env.DB, mailboxId, content)) || (await isRepeated())) return 'duplicate';

  const now = Date.now();
  const receivedAt = Math.min(Math.max(content.sentAt ?? now, 0), now);
  const size = bytes.byteLength;
  const state = await chooseState(env, mailboxId, labels, content, folder);
  await registerImport(env.DB, { id, recipient, size, receivedAt });
  try {
    await env.RAW.put(rawKeyOf(id), bytes, {
      httpMetadata: { contentType: 'message/rfc822' },
      customMetadata: { recipient, receivedAt: receivedAt.toString() },
    });
    await storeFiles(env.RAW, id, content);
    const [oldest, ...mergedThreads] = await findRelatedThreads(env.DB, mailboxId, content);
    const threadId = oldest ?? (id as string as ThreadId);
    await insertMessage(
      env.DB,
      { id, mailboxId, threadId, mergedThreads, receivedAt, size },
      content,
      state,
    );
  } catch (error) {
    await removeMessageFiles(env.RAW, id);
    await env.RAW.delete(rawKeyOf(id));
    await removeImport(env.DB, id);
    // Dois pedidos iguais ao mesmo tempo: o outro ganhou.
    if (await isRepeated()) return 'duplicate';
    throw error;
  }
  return 'imported';
}
