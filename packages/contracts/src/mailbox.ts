import * as z from 'zod';

import { retentionDaysSchema } from './retention';
import { spamLevelSchema } from './spam';
import { listBodyImages, writtenBodySchema } from './written-body';
import './zod-config';

export const mailboxIdSchema = z.uuid({ version: 'v7' }).brand<'MailboxId'>();
export type MailboxId = z.infer<typeof mailboxIdSchema>;

/** Em caracteres do JSON. */
const MAX_SIGNATURE = 5_000;

/** Vazia quando a pessoa não usa. Sem imagens: elas são arquivos de um rascunho. */
export const signatureSchema = writtenBodySchema.refine(
  (body) => JSON.stringify(body).length <= MAX_SIGNATURE && listBodyImages(body).length === 0,
);

export const mailboxSchema = z.strictObject({
  id: mailboxIdSchema,
  name: z.string(),
  addresses: z.array(z.string()),
  /** Assinatura da pessoa nesta caixa. Em uma caixa compartilhada, cada uma tem a sua. */
  signature: signatureSchema,
  spamLevel: spamLevelSchema,
  /** Em quantos dias cada pasta apaga o que está nela. */
  retention: z.strictObject({ trash: retentionDaysSchema, spam: retentionDaysSchema }),
  /** Mensagens não lidas em cada pasta que mostra contagem. */
  unread: z.strictObject({ inbox: z.int().min(0), spam: z.int().min(0) }),
  /** Enviadas com problema que ninguém abriu ainda. */
  problems: z.int().min(0),
});
export type Mailbox = z.infer<typeof mailboxSchema>;

/** `GET /api/mailboxes`: só as caixas de quem pediu. */
export const mailboxListSchema = z.strictObject({ mailboxes: z.array(mailboxSchema) });
export type MailboxList = z.infer<typeof mailboxListSchema>;

/** `PUT /api/mailboxes/:id/signature` */
export const signatureRequestSchema = z.strictObject({ signature: signatureSchema });
export type SignatureRequest = z.infer<typeof signatureRequestSchema>;
