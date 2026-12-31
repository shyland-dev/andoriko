import * as z from 'zod';

import { filterIdSchema } from './filter';
import { mailboxIdSchema } from './mailbox';
import { messageIdSchema } from './message-id';
import { deliverySchema, outgoingSchema, sendProblemSchema } from './outgoing';
import { pictureIdSchema } from './picture';
import { spamReasonSchema } from './spam';
import './zod-config';

export const threadIdSchema = z.uuid({ version: 'v7' }).brand<'ThreadId'>();
export type ThreadId = z.infer<typeof threadIdSchema>;

/** `scheduled` guarda o que espera a hora marcada, e de lá só sai para os enviados. */
export const folderSchema = z.enum(['inbox', 'archive', 'sent', 'scheduled', 'spam', 'trash']);
export type Folder = z.infer<typeof folderSchema>;

/**
 * Pastas e as listas que atravessam pastas. `all` e `starred` deixam de fora os agendados, o spam e
 * a lixeira.
 */
export const mailViewSchema = z.enum([...folderSchema.options, 'all', 'starred']);
export type MailView = z.infer<typeof mailViewSchema>;

/** Posição na lista: hora de recebimento e id da última mensagem mostrada. */
export const messageCursorSchema = z.string().regex(/^\d{1,15}_[\da-f-]{36}$/);

/** `GET /api/messages` */
export const messageListQuerySchema = z.strictObject({
  view: mailViewSchema,
  /** Sem ela, junta todas as caixas da pessoa. */
  mailboxId: mailboxIdSchema.optional(),
  /** `threads` mostra uma linha por conversa. */
  groupBy: z.enum(['threads', 'messages']).default('threads'),
  unread: z.literal('true').optional(),
  cursor: messageCursorSchema.optional(),
});
export type MessageListQuery = z.infer<typeof messageListQuerySchema>;

export const MAX_SEARCH_LENGTH = 500;

function isTimeZone(value: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: value }));
  } catch {
    return false;
  }
}

/**
 * `POST /api/messages/search`. É `POST` para o texto buscado não aparecer em endereço nem em log.
 * A linha de cada conversa é a mesma da lista, mesmo que o texto esteja em uma mensagem anterior.
 */
export const messageSearchRequestSchema = messageListQuerySchema.omit({ unread: true }).extend({
  text: z.string().max(MAX_SEARCH_LENGTH),
  /** Fuso de quem busca, para `antes:` e `depois:`. */
  timeZone: z.string().max(64).refine(isTimeZone),
});
export type MessageSearchRequest = z.infer<typeof messageSearchRequestSchema>;

/** Uma linha da lista. Em uma conversa, os dados são os da mensagem mais recente na lista. */
export const messageRowSchema = z.strictObject({
  id: messageIdSchema,
  threadId: threadIdSchema,
  mailboxId: mailboxIdSchema,
  folder: folderSchema,
  /**
   * Nome ou endereço de quem escreveu, do mais antigo ao mais recente. Nos enviados, de quem recebe,
   * sem as cópias ocultas.
   */
  people: z.array(z.string()),
  subject: z.string(),
  snippet: z.string(),
  /** Nos agendados, a hora de sair. */
  receivedAt: z.int(),
  messageCount: z.int().min(1),
  unreadCount: z.int().min(0),
  isStarred: z.boolean(),
  hasAttachments: z.boolean(),
  isUnreadable: z.boolean(),
  /** De uma das enviadas da conversa. Antes da dúvida, vem o que falhou com certeza. */
  problem: sendProblemSchema.nullable(),
});
export type MessageRow = z.infer<typeof messageRowSchema>;

export const messagePageSchema = z.strictObject({
  messages: z.array(messageRowSchema),
  /** Vazio na última página. */
  nextCursor: messageCursorSchema.nullable(),
});
export type MessagePage = z.infer<typeof messagePageSchema>;

const personSchema = z.strictObject({ name: z.string(), address: z.string() });
const checkResultSchema = z.enum(['pass', 'fail', 'none']);

export const attachmentSchema = z.strictObject({
  position: z.int().min(0),
  /** Vazio quando quem enviou não deu nome. */
  fileName: z.string(),
  contentType: z.string(),
  contentId: z.string().nullable(),
  /** Faz parte do corpo. Alguns programas marcam assim até o que a pessoa anexou. */
  isInline: z.boolean(),
  /** Pode executar algo ao ser aberto. */
  isRisky: z.boolean(),
  size: z.int().min(0),
});
export type Attachment = z.infer<typeof attachmentSchema>;

export const messageSchema = z.strictObject({
  id: messageIdSchema,
  threadId: threadIdSchema,
  mailboxId: mailboxIdSchema,
  folder: folderSchema,
  from: personSchema,
  /** Só de quem usa esta instalação, e nunca em um remetente que pode ser forjado. */
  senderPicture: pictureIdSchema.nullable(),
  /** `bcc` só vem para quem enviou. */
  recipients: z.array(
    personSchema.extend({
      kind: z.enum(['to', 'cc', 'bcc', 'reply_to']),
      /** Vazio na recebida e enquanto não há notícia. */
      delivery: deliverySchema.nullable(),
    }),
  ),
  subject: z.string(),
  snippet: z.string(),
  size: z.int().min(0),
  sentAt: z.int().nullable(),
  receivedAt: z.int(),
  isRead: z.boolean(),
  isStarred: z.boolean(),
  /** Não foi possível ler: só o original está disponível. */
  isUnreadable: z.boolean(),
  authentication: z.strictObject({
    spf: checkResultSchema,
    dkim: checkResultSchema,
    dmarc: checkResultSchema,
  }),
  /** Vazio se ela não foi sozinha para o spam. */
  spamReasons: z.array(spamReasonSchema),
  attachments: z.array(attachmentSchema),
  /** Mostrar as imagens remotas sem perguntar. Só com DMARC aprovado. */
  isSenderTrusted: z.boolean(),
  /** Vazio na mensagem recebida. */
  outgoing: outgoingSchema.nullable(),
});
export type Message = z.infer<typeof messageSchema>;

/** `GET /api/threads/:id`: da mais antiga à mais recente, de todas as pastas. */
export const threadSchema = z.strictObject({
  messages: z.array(messageSchema),
  /** A conversa tem mensagens mais antigas, que não vieram. */
  isTruncated: z.boolean(),
});
export type Thread = z.infer<typeof threadSchema>;

/** `GET /api/messages/:id/body`. O HTML vem como foi recebido: a interface precisa limpar. */
export const messageBodySchema = z.strictObject({
  text: z.string(),
  html: z.string().nullable(),
  /** Falta uma parte, disponível só no original. */
  isTruncated: z.boolean(),
});
export type MessageBody = z.infer<typeof messageBodySchema>;

/** `POST /api/messages/:id/remote-image`: o Worker busca a imagem no lugar da pessoa. */
export const remoteImageRequestSchema = z.strictObject({ url: z.string().max(8_192) });
export type RemoteImageRequest = z.infer<typeof remoteImageRequestSchema>;

export const MAX_CHANGED_MESSAGES = 5_000;

/** Uma enviada só vai para o spam ou a lixeira. Nos outros casos, fica ou volta para os enviados. */
export const targetFolderSchema = folderSchema.exclude(['sent', 'scheduled']);
export type TargetFolder = z.infer<typeof targetFolderSchema>;

export const messageChangeSchema = z.union([
  z.strictObject({ isRead: z.boolean() }),
  z.strictObject({ isStarred: z.boolean() }),
  z.strictObject({ folder: targetFolderSchema }),
]);
export type MessageChange = z.infer<typeof messageChangeSchema>;

export const messageTargetSchema = z.union([
  z.strictObject({ messageIds: z.array(messageIdSchema).min(1).max(MAX_CHANGED_MESSAGES) }),
  /** As mensagens das conversas que estão na lista aberta. */
  z.strictObject({
    threadIds: z.array(threadIdSchema).min(1).max(MAX_CHANGED_MESSAGES),
    view: mailViewSchema,
  }),
  /** A lista inteira, sem o que chegou depois de `until`. */
  z.strictObject({ view: mailViewSchema, mailboxId: mailboxIdSchema.optional(), until: z.int() }),
  /** O que já chegou e combina com um filtro salvo. */
  z.strictObject({ filterId: filterIdSchema }),
]);
export type MessageTarget = z.infer<typeof messageTargetSchema>;

/** `POST /api/messages/changes` */
export const messageChangeRequestSchema = z.strictObject({
  change: messageChangeSchema,
  target: messageTargetSchema,
});
export type MessageChangeRequest = z.infer<typeof messageChangeRequestSchema>;

export const messageChangeResultSchema = z.strictObject({
  /** Para desfazer, enviar cada item como um novo pedido. */
  undo: z.array(
    z.strictObject({
      change: messageChangeSchema,
      target: z.strictObject({ messageIds: z.array(messageIdSchema) }),
    }),
  ),
  /** O limite por pedido foi atingido: repetir o mesmo pedido continua. */
  hasMore: z.boolean(),
});
export type MessageChangeResult = z.infer<typeof messageChangeResultSchema>;
