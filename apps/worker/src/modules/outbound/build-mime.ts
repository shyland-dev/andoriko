import { formatReferences } from '@andoriko/core';

import type { Person } from '../messages/read-message';
import { encodeBase64Lines } from './base64';
import { toMediaType, type OutgoingAttachment, type OutgoingMessage } from './send-provider';

const encoder = new TextEncoder();
/** Um pedaço codificado tem no máximo 75 caracteres, contando `=?UTF-8?B?` e `?=`. */
const WORD_BYTES = 45;
const PLAIN = /^[\x20-\x7e]*$/;
const MAX_PLAIN = 60;
const MAX_REFERENCES = 8_000;

/** Quebra um texto sem partir caracteres, em pedaços de até `limit` bytes. */
function splitText(text: string, limit: number): string[] {
  const parts: string[] = [];
  let part = '';
  let size = 0;
  for (const character of text) {
    const length = encoder.encode(character).length;
    if (size + length > limit) {
      parts.push(part);
      part = '';
      size = 0;
    }
    part += character;
    size += length;
  }
  return [...parts, part];
}

/** Nada que venha da mensagem pode abrir outra linha no cabeçalho. */
const oneLine = (text: string) => text.replace(/\p{Cc}+/gu, ' ');

function encodeWords(text: string): string {
  return splitText(text, WORD_BYTES)
    .map((part) => `=?UTF-8?B?${btoa(String.fromCharCode(...encoder.encode(part)))}?=`)
    .join('\r\n ');
}

function formatText(value: string): string {
  const text = oneLine(value);
  return PLAIN.test(text) && text.length <= MAX_PLAIN && !text.includes('=?')
    ? text
    : encodeWords(text);
}

function formatPerson({ name, address }: Person): string {
  const text = oneLine(name).trim();
  if (text === '') return address;
  const isPlain = PLAIN.test(text) && text.length <= MAX_PLAIN && !text.includes('=?');
  const label = isPlain ? `"${text.replace(/["\\]/g, '\\$&')}"` : encodeWords(text);
  return `${label} <${address}>`;
}

const formatPeople = (people: Person[]) => people.map(formatPerson).join(',\r\n ');

/** `filename`, na forma da RFC 2231 quando tem acento ou é longo. */
function formatFileName(value: string): string {
  const name = oneLine(value);
  if (PLAIN.test(name) && name.length <= MAX_PLAIN) {
    return `filename="${name.replace(/["\\]/g, '\\$&')}"`;
  }
  return splitText(name, 20)
    .map((part, index) => {
      const encoded = [...encoder.encode(part)]
        .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
        .join('');
      return `filename*${index.toString()}*=${index === 0 ? "UTF-8''" : ''}${encoded}`;
    })
    .join(';\r\n ');
}

interface Part {
  headers: string[];
  body: () => Iterable<string>;
}

const textPart = (subtype: 'plain' | 'html', text: string): Part => ({
  headers: [`Content-Type: text/${subtype}; charset=utf-8`, 'Content-Transfer-Encoding: base64'],
  body: () => encodeBase64Lines(encoder.encode(text)),
});

function filePart(
  { fileName, contentType, contentId, content }: OutgoingAttachment,
  inline: boolean,
) {
  const id = contentId?.replace(/[^\x21-\x7e]|[<>]/g, '');
  return {
    headers: [
      `Content-Type: ${toMediaType(contentType)}`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: ${inline ? 'inline' : 'attachment'};\r\n ${formatFileName(fileName)}`,
      ...(inline && id ? [`Content-ID: <${id}>`] : []),
    ],
    body: () => encodeBase64Lines(new Uint8Array(content)),
  } satisfies Part;
}

/** Com uma parte só, ela mesma. O `_` da divisa não existe em base64, então nada a imita. */
function joinParts(subtype: 'mixed' | 'related' | 'alternative', id: string, parts: Part[]): Part {
  const [only] = parts;
  if (only !== undefined && parts.length === 1) return only;
  const boundary = `_${subtype}_${id}`;
  return {
    headers: [`Content-Type: multipart/${subtype};\r\n boundary="${boundary}"`],
    *body() {
      for (const { headers, body } of parts) {
        yield `--${boundary}\r\n${headers.join('\r\n')}\r\n\r\n`;
        yield* body();
        yield '\r\n';
      }
      yield `--${boundary}--\r\n`;
    },
  };
}

function toContent({ id, text, html, attachments }: OutgoingMessage): Part {
  const isInline = (file: OutgoingAttachment) =>
    html !== null && file.isInline && file.contentId !== null;
  const bodies = [textPart('plain', text)];
  if (html !== null) {
    const images = attachments.filter(isInline).map((file) => filePart(file, true));
    bodies.push(joinParts('related', id, [textPart('html', html), ...images]));
  }
  const files = attachments.filter((file) => !isInline(file)).map((file) => filePart(file, false));
  return joinParts('mixed', id, [joinParts('alternative', id, bodies), ...files]);
}

/**
 * A mensagem como ela viaja, em pedaços. Só tem ASCII, e nenhuma linha começa com ponto, que no
 * SMTP teria outro sentido. A cópia oculta fica de fora: ela só existe no envelope.
 */
export function* buildMime(
  message: OutgoingMessage,
  { rfcId, date }: { rfcId: string; date: Date },
): Generator<string> {
  const { from, to, cc, subject, references } = message;
  const { headers, body } = toContent(message);
  const parent = references.at(-1);
  yield [
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${rfcId}>`,
    `From: ${formatPerson(from)}`,
    // Sem destinatário visível, alguns servidores recusam a mensagem sem este campo.
    `To: ${to.length > 0 ? formatPeople(to) : 'undisclosed-recipients:;'}`,
    ...(cc.length > 0 ? [`Cc: ${formatPeople(cc)}`] : []),
    `Subject: ${formatText(subject)}`,
    ...(parent === undefined
      ? []
      : [
          `In-Reply-To: <${parent}>`,
          `References: ${formatReferences(references, MAX_REFERENCES).replaceAll(' ', '\r\n ')}`,
        ]),
    'MIME-Version: 1.0',
    ...headers,
    '\r\n',
  ].join('\r\n');
  yield* body();
}
