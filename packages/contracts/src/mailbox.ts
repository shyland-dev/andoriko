import * as z from 'zod';

import './zod-config';

export const mailboxIdSchema = z.uuid({ version: 'v7' }).brand<'MailboxId'>();
export type MailboxId = z.infer<typeof mailboxIdSchema>;

export const mailboxSchema = z.strictObject({
  id: mailboxIdSchema,
  name: z.string(),
  addresses: z.array(z.string()),
  /** Mensagens não lidas em cada pasta que mostra contagem. */
  unread: z.strictObject({ inbox: z.int().min(0), spam: z.int().min(0) }),
});
export type Mailbox = z.infer<typeof mailboxSchema>;

/** `GET /api/mailboxes`: só as caixas de quem pediu. */
export const mailboxListSchema = z.strictObject({ mailboxes: z.array(mailboxSchema) });
export type MailboxList = z.infer<typeof mailboxListSchema>;
