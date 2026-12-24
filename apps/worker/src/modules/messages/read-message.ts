import { createHash } from 'node:crypto';

import {
  cleanFileName,
  clip,
  createSnippet,
  htmlToText,
  parseAuthentication,
  parseMessageIds,
  type Authentication,
} from '@andoriko/core';
import PostalMime, { type Address, type Attachment, type Email } from 'postal-mime';

/** Nome com que o Cloudflare assina o `Authentication-Results` do que recebe. */
const RECEIVING_SERVER = 'mx.cloudflare.net';
/** Uma linha do D1 vai até 2 MB, e um caractere ocupa até 3 bytes. */
const MAX_TEXT = 500_000;
/** Muito acima do uso real. O que passar disso continua no original. */
const MAX_ATTACHMENTS = 200;
const MAX_HEADER = 1_000;

export type RecipientKind = 'to' | 'cc' | 'reply_to';

export interface Person {
  name: string;
  address: string;
}

export interface ReadAttachment {
  fileName: string;
  contentType: string;
  /** Usado pelo HTML para mostrar a imagem no corpo. */
  contentId: string | null;
  isInline: boolean;
  content: Attachment['content'];
}

export interface ReadMessage extends Authentication {
  /** Igual em duas entregas da mesma mensagem. Os cabeçalhos de trânsito ficam de fora. */
  fingerprint: string;
  rfcId: string | null;
  references: string[];
  from: Person;
  recipients: (Person & { kind: RecipientKind })[];
  subject: string;
  text: string;
  snippet: string;
  html: string | null;
  sentAt: number | null;
  attachments: ReadAttachment[];
  /** O texto ou a lista de anexos foi cortado. */
  isTruncated: boolean;
}

function toPeople(addresses: Address[] | undefined): Person[] {
  return (addresses ?? []).flatMap((entry) =>
    (entry.group ?? [entry]).map(({ name, address }) => ({
      name: clip(name, MAX_HEADER),
      address: clip(address.toLowerCase(), MAX_HEADER),
    })),
  );
}

function toFingerprint(recipient: string, email: Email): string {
  const hash = createHash('sha256');
  // O tamanho na frente impede que o fim de um campo se confunda com o começo do seguinte.
  const add = (value: string | Uint8Array) => {
    hash.update(`${value.length.toString()}:`).update(value);
  };
  add(recipient);
  for (const name of ['message-id', 'date', 'from', 'to', 'cc', 'subject']) {
    add(email.headers.find(({ key }) => key === name)?.value ?? '');
  }
  add(email.text ?? '');
  add(email.html ?? '');
  for (const { filename, content } of email.attachments) {
    add(filename ?? '');
    add(typeof content === 'string' ? content : new Uint8Array(content));
  }
  return hash.digest('hex');
}

function toTimestamp(date: string | undefined): number | null {
  const time = Date.parse(date ?? '');
  return Number.isNaN(time) ? null : time;
}

/** Devolve `undefined` se a mensagem não pode ser lida. Tentar de novo não mudaria o resultado. */
export async function readMessage(
  bytes: ArrayBuffer,
  recipient: string,
): Promise<ReadMessage | undefined> {
  let email: Email;
  try {
    email = await PostalMime.parse(bytes, { rfc822Attachments: true });
  } catch (error) {
    console.warn('Mensagem ilegível:', error instanceof Error ? error.name : 'erro desconhecido');
    return undefined;
  }
  if (email.headers.length === 0) return undefined;

  const text = email.text?.trim() ? email.text : htmlToText(email.html ?? '');
  const authentication = email.headers.find(({ key }) => key === 'authentication-results')?.value;
  return {
    fingerprint: toFingerprint(recipient, email),
    rfcId: parseMessageIds(email.messageId ?? '')[0] ?? null,
    references: parseMessageIds(`${email.references ?? ''} ${email.inReplyTo ?? ''}`),
    from: toPeople(email.from && [email.from])[0] ?? { name: '', address: '' },
    recipients: [
      ...toPeople(email.to).map((person) => ({ ...person, kind: 'to' as const })),
      ...toPeople(email.cc).map((person) => ({ ...person, kind: 'cc' as const })),
      ...toPeople(email.replyTo).map((person) => ({ ...person, kind: 'reply_to' as const })),
    ],
    subject: clip(email.subject ?? '', MAX_HEADER),
    text: clip(text, MAX_TEXT),
    snippet: createSnippet(text),
    html: email.html ?? null,
    sentAt: toTimestamp(email.date),
    attachments: email.attachments
      .slice(0, MAX_ATTACHMENTS)
      .map(({ filename, mimeType, contentId, disposition, content }) => ({
        fileName: cleanFileName(filename ?? ''),
        contentType: clip(mimeType, MAX_HEADER),
        contentId: parseMessageIds(contentId ?? '')[0] ?? null,
        isInline: disposition === 'inline',
        content,
      })),
    isTruncated: text.length > MAX_TEXT || email.attachments.length > MAX_ATTACHMENTS,
    ...parseAuthentication(authentication ?? '', RECEIVING_SERVER),
  };
}
