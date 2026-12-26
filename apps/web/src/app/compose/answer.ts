import type { DraftContent, Message } from '@andoriko/contracts';

import type { Messages } from '../i18n/pt-br';
import type { Recipient } from './recipients';

export type AnswerKind = 'reply' | 'replyAll' | 'forward';
type Person = Message['from'];

/** Limites do rascunho. Os dados vêm de quem enviou, e podem passar deles. */
const MAX_NAME = 200;
const MAX_ADDRESS = 320;
const MAX_SUBJECT = 998;
const MAX_HEADING = 10_000;

const HAS_REPLY = /^\s*(re|res|aw|sv|antw|rif)\s*(\[\d+\])?\s*:/i;
const HAS_FORWARD = /^\s*(fwd?|enc|tr|wg)\s*:/i;

const oneLine = (text: string, length: number) => text.replace(/\s+/g, ' ').trim().slice(0, length);
const keyOf = ({ address }: Person) => address.toLowerCase();
const formatPerson = ({ name, address }: Person) =>
  name === '' || name === address ? address : `${name} <${address}>`;

/** Quem recebe a resposta. `own` são os endereços da pessoa, que ficam de fora. */
export function answerRecipients(
  kind: AnswerKind,
  { from, recipients, outgoing }: Message,
  own: ReadonlySet<string>,
): Recipient[] {
  if (kind === 'forward') return [];
  const of = (type: Message['recipients'][number]['kind']) =>
    recipients.filter((person) => person.kind === type);
  const replyTo = of('reply_to');
  // Responder ao que a própria pessoa enviou continua com quem recebeu.
  const main = outgoing !== null ? of('to') : replyTo.length > 0 ? replyTo : [from];
  const others = kind === 'replyAll' && outgoing === null ? of('to') : [];
  const copies = kind === 'replyAll' ? of('cc') : [];

  const seen = new Set<string>();
  const pick = (people: Person[], type: Recipient['kind'], skipsOwn: boolean): Recipient[] =>
    people.flatMap((person) => {
      const key = keyOf(person);
      if (key === '' || seen.has(key) || (skipsOwn && own.has(key))) return [];
      seen.add(key);
      const name = person.name === person.address ? '' : oneLine(person.name, MAX_NAME);
      return [{ kind: type, name, address: oneLine(person.address, MAX_ADDRESS) }];
    });
  const answered = [
    ...pick(main, 'to', kind === 'replyAll'),
    ...pick(others, 'to', true),
    ...pick(copies, 'cc', true),
  ];
  // Só sobrou a própria pessoa: ela escreveu para si mesma.
  return answered.length > 0 ? answered : pick(main, 'to', false);
}

/** Só aparece quando muda alguma coisa. */
export const canReplyAll = (message: Message, own: ReadonlySet<string>): boolean =>
  answerRecipients('replyAll', message, own).length >
  answerRecipients('reply', message, own).length;

/** O endereço que recebeu a mensagem, se for da caixa dela. */
function pickSender({ from, recipients, outgoing }: Message, addresses: readonly string[]): string {
  const known = new Set(addresses);
  const candidates = outgoing !== null ? [from] : recipients;
  return candidates.map(keyOf).find((address) => known.has(address)) ?? addresses[0] ?? '';
}

function createHeading(
  kind: AnswerKind,
  { from, recipients, subject, receivedAt }: Message,
  texts: Messages['compose']['quote'],
  locale: string,
): string {
  const date = new Date(receivedAt).toLocaleString(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  if (kind !== 'forward') return oneLine(texts.wrote(date, formatPerson(from)), MAX_HEADING);
  // A cópia oculta não vai: quem recebe não pode saber dela.
  const list = (type: 'to' | 'cc') =>
    recipients
      .filter((person) => person.kind === type)
      .map(formatPerson)
      .join(', ');
  const lines = [
    [texts.from, formatPerson(from)],
    [texts.date, date],
    [texts.subject, subject],
    [texts.to, list('to')],
    [texts.cc, list('cc')],
  ].filter(([, value]) => value !== '');
  return [
    `---------- ${texts.forwarded} ----------`,
    ...lines.map(([label = '', value = '']) => `${label}: ${oneLine(value, MAX_HEADING)}`),
  ]
    .join('\n')
    .slice(0, MAX_HEADING);
}

export interface AnswerOptions {
  /** Os endereços da caixa da mensagem. */
  addresses: readonly string[];
  /** Todos os endereços da pessoa. */
  own: ReadonlySet<string>;
  texts: Messages['compose']['quote'];
  locale: string;
}

/** Começa a resposta ou o encaminhamento. O texto citado é montado pelo servidor. */
export function createAnswer(
  kind: AnswerKind,
  message: Message,
  { addresses, own, texts, locale }: AnswerOptions,
): DraftContent {
  const isForward = kind === 'forward';
  const hasPrefix = (isForward ? HAS_FORWARD : HAS_REPLY).test(message.subject);
  const prefix = hasPrefix ? '' : isForward ? 'Fwd: ' : 'Re: ';
  return {
    from: pickSender(message, addresses),
    recipients: answerRecipients(kind, message, own),
    subject: oneLine(`${prefix}${message.subject}`, MAX_SUBJECT),
    body: [],
    source: {
      kind: isForward ? 'forward' : 'reply',
      messageId: message.id,
      heading: createHeading(kind, message, texts, locale),
      hasQuote: true,
      attachments: isForward
        ? message.attachments.filter((file) => !isBodyImage(file)).map(({ position }) => position)
        : [],
    },
    hasSignature: true,
  };
}

/** Estas seguem com o texto citado, sem aparecer como anexo. */
export const isBodyImage = ({
  isInline,
  contentId,
}: Pick<Message['attachments'][number], 'isInline' | 'contentId'>): boolean =>
  isInline && contentId !== null;
