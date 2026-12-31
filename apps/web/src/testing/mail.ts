import type {
  Mailbox,
  MailboxId,
  Message,
  MessageId,
  MessageRow,
  ThreadId,
} from '@andoriko/contracts';

function uuid(kind: number, number: number): string {
  return `019b4d5e-000${kind.toString()}-7000-8000-${number.toString().padStart(12, '0')}`;
}

export const MAILBOX: Mailbox = {
  id: uuid(1, 1) as MailboxId,
  name: 'Pessoal',
  addresses: ['ana@example.com'],
  signature: [],
  spamLevel: 'normal',
  retention: { trash: null, spam: null },
  unread: { inbox: 2, spam: 0 },
  problems: 0,
};
export const OTHER_MAILBOX: Mailbox = {
  id: uuid(1, 2) as MailboxId,
  name: 'Trabalho',
  addresses: ['ana@example.org'],
  signature: [],
  spamLevel: 'normal',
  retention: { trash: null, spam: null },
  unread: { inbox: 3, spam: 1 },
  problems: 0,
};

/** Conversa de número `number`: quanto maior, mais antiga. */
export function createRow(number: number, changes: Partial<MessageRow> = {}): MessageRow {
  return {
    id: uuid(2, number) as MessageId,
    threadId: uuid(3, number) as ThreadId,
    mailboxId: MAILBOX.id,
    folder: 'inbox',
    people: [`Pessoa ${number.toString()}`],
    subject: `Assunto ${number.toString()}`,
    snippet: 'Começo do texto',
    receivedAt: Date.UTC(2026, 0, 31) - number * 60_000,
    messageCount: 1,
    unreadCount: 0,
    isStarred: false,
    hasAttachments: false,
    isUnreadable: false,
    problem: null,
    ...changes,
  };
}

export function createRows(total: number, first = 1): MessageRow[] {
  return Array.from({ length: total }, (_, index) => createRow(first + index));
}

export function cursorOf(row: MessageRow): string {
  return `${row.receivedAt.toString()}_${row.id}`;
}

/** Mensagem de número `number` da conversa de `createRow(1)`. */
export function createMessage(number: number, changes: Partial<Message> = {}): Message {
  return {
    id: uuid(2, number) as MessageId,
    threadId: uuid(3, 1) as ThreadId,
    mailboxId: MAILBOX.id,
    folder: 'inbox',
    from: { name: 'Bia', address: 'bia@example.org' },
    senderPicture: null,
    recipients: [{ kind: 'to', name: 'Ana', address: 'ana@example.com', delivery: null }],
    subject: 'Assunto 1',
    snippet: `Começo ${number.toString()}`,
    size: 2_048,
    sentAt: null,
    outgoing: null,
    receivedAt: Date.UTC(2026, 0, 31) + number * 60_000,
    isRead: true,
    isStarred: false,
    isUnreadable: false,
    authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
    spamReasons: [],
    attachments: [],
    isSenderTrusted: false,
    ...changes,
  };
}
