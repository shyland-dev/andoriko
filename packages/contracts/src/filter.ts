import * as z from 'zod';

import { messageIdSchema } from './message-id';
import './zod-config';

/** Por caixa. Todos são conferidos a cada mensagem que chega. */
export const MAX_FILTERS = 50;
export const MAX_BLOCKED_SENDERS = 500;

export const filterIdSchema = z.uuid({ version: 'v7' }).brand<'FilterId'>();
export type FilterId = z.infer<typeof filterIdSchema>;

/** Procura palavras inteiras e seguidas, como a busca. Sem letra nem número, não acharia nada. */
export const filterTermSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/[\p{L}\p{N}]/u);
const termsSchema = z.array(filterTermSchema).max(20);

/** Cada campo aceita qualquer um dos seus termos. Os campos preenchidos precisam combinar todos. */
export const filterConditionsSchema = z
  .strictObject({
    from: termsSchema,
    to: termsSchema,
    subject: termsSchema,
    /** No assunto ou no texto. */
    words: termsSchema,
    hasAttachment: z.boolean(),
  })
  .refine(
    ({ hasAttachment, ...terms }) =>
      hasAttachment || Object.values(terms).some((list) => list.length > 0),
  );
export type FilterConditions = z.infer<typeof filterConditionsSchema>;

/** Só mexe na mensagem, dentro da caixa dela: um filtro não encaminha nem leva a outra caixa. */
export const filterActionsSchema = z
  .strictObject({
    folder: z.enum(['archive', 'trash']).nullable(),
    isRead: z.boolean(),
    isStarred: z.boolean(),
  })
  .refine(({ folder, isRead, isStarred }) => folder !== null || isRead || isStarred);
export type FilterActions = z.infer<typeof filterActionsSchema>;

/** `POST /api/mailboxes/:id/filters`, `PUT .../filters/:filterId` e `POST .../filter-preview` */
export const filterRequestSchema = z.strictObject({
  conditions: filterConditionsSchema,
  actions: filterActionsSchema,
});
export type FilterRequest = z.infer<typeof filterRequestSchema>;

export const filterSchema = filterRequestSchema.extend({ id: filterIdSchema });
export type Filter = z.infer<typeof filterSchema>;

export const filterCreatedSchema = z.strictObject({ id: filterIdSchema });

/** O que já está na entrada e no arquivo e combina com o filtro. */
export const filterPreviewSchema = z.strictObject({
  matched: z.int().min(0),
  /** Das que combinam, quantas mudariam. */
  changed: z.int().min(0),
  /** Algumas delas, primeiro as que mudariam. */
  examples: z.array(
    z.strictObject({
      id: messageIdSchema,
      sender: z.string(),
      subject: z.string(),
      receivedAt: z.int(),
    }),
  ),
});
export type FilterPreview = z.infer<typeof filterPreviewSchema>;

/** Um endereço, ou um domínio com os subdomínios dele. */
export const blockedSenderSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .regex(/^(?:[^\s@<>",;]+@)?(?:[\p{L}\p{N}_-]+\.)+[\p{L}\p{N}-]{2,}$/u);

/** `PUT /api/mailboxes/:id/blocked-senders`: o endereço vai no corpo, para não aparecer em log. */
export const blockRequestSchema = z.strictObject({
  sender: blockedSenderSchema,
  isBlocked: z.boolean(),
});
export type BlockRequest = z.infer<typeof blockRequestSchema>;

/** `GET /api/mailboxes/:id/rules` */
export const mailboxRulesSchema = z.strictObject({
  filters: z.array(filterSchema),
  blockedSenders: z.array(z.string()),
});
export type MailboxRules = z.infer<typeof mailboxRulesSchema>;
