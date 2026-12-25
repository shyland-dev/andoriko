import type { MailboxId, MessageId, UserId } from '@andoriko/contracts';

import type { Env } from '../../env';
import { streamBody, type Write } from '../../http/stream-body';
import { rawKeyOf } from '../inbound/inbound.service';
import { attachmentKeyOf, htmlKeyOf } from '../messages/message-files';
import { buildMime } from '../outbound/build-mime';
import type { OutgoingAttachment } from '../outbound/send-provider';
import { findContent, listForExport, type ExportedMessage } from './export.repository';
import { MboxEscaper, mboxSeparator } from './mbox';

const encoder = new TextEncoder();

/** Os nomes que o Google Takeout usa, e que outros programas já sabem ler. */
const FOLDER_LABELS = {
  inbox: 'Inbox',
  archive: 'Archived',
  sent: 'Sent',
  scheduled: 'Scheduled',
  spam: 'Spam',
  trash: 'Trash',
} as const satisfies Record<ExportedMessage['folder'], string>;

function labelsOf({ folder, isRead, isStarred }: ExportedMessage): string {
  const labels = [
    FOLDER_LABELS[folder],
    isRead ? 'Opened' : 'Unread',
    ...(isStarred ? ['Starred'] : []),
  ];
  return `X-Gmail-Labels: ${labels.join(',')}\r\n`;
}

/** Uma escrita aqui, ou uma recebida que perdeu o original. A cópia oculta não vai. */
async function* rebuild(env: Env, id: MessageId): AsyncGenerator<string> {
  const content = await findContent(env.DB, id);
  // Apagada durante a exportação.
  if (content === undefined) return;
  const { files, rfcId, sentAt, receivedAt, hasHtml, ...message } = content;
  let isIncomplete = false;
  const attachments: OutgoingAttachment[] = [];
  for (const { position, ...file } of files) {
    const stored = await env.RAW.get(attachmentKeyOf(id, position));
    if (stored === null) isIncomplete = true;
    else {
      const fileName = file.fileName || `attachment-${(position + 1).toString()}`;
      attachments.push({ ...file, fileName, content: await stored.arrayBuffer() });
    }
  }
  const html = hasHtml ? await env.RAW.get(htmlKeyOf(id)) : null;
  if (hasHtml && html === null) isIncomplete = true;
  if (isIncomplete) {
    // Uma mensagem com defeito não pode impedir alguém de levar as outras.
    console.warn(`Mensagem ${id} exportada sem um dos arquivos`);
    yield 'X-Andoriko-Incomplete: yes\r\n';
  }
  const domain = message.from.address.split('@').at(-1) ?? 'localhost';
  yield* buildMime(
    { ...message, id, html: html && (await html.text()), attachments },
    { rfcId: rfcId ?? `${id}@${domain}`, date: new Date(sentAt ?? receivedAt) },
  );
}

async function writeMessage(env: Env, message: ExportedMessage, write: Write): Promise<void> {
  const { id, fromAddress, receivedAt, sendStatus } = message;
  await write(encoder.encode(mboxSeparator(fromAddress, receivedAt) + labelsOf(message)));
  const escaper = new MboxEscaper();
  const append = async (chunk: Uint8Array) => {
    for (const piece of escaper.push(chunk)) await write(piece);
  };
  const original = sendStatus === null ? await env.RAW.get(rawKeyOf(id)) : null;
  if (original !== null) {
    const body = original.body as ReadableStream<Uint8Array>;
    for await (const chunk of body) await append(chunk);
  } else for await (const chunk of rebuild(env, id)) await append(encoder.encode(chunk));
  await write(escaper.end());
}

/** A caixa inteira em um `.mbox`, da mais antiga à mais nova. */
export function streamMailbox(env: Env, userId: UserId, mailboxId: MailboxId) {
  return streamBody(`a caixa ${mailboxId}`, async (_writable, write) => {
    let after = 0;
    for (;;) {
      const page = await listForExport(env.DB, userId, mailboxId, after);
      const last = page.at(-1);
      if (last === undefined) return;
      for (const message of page) await writeMessage(env, message, write);
      after = last.seq;
    }
  });
}
