import * as z from 'zod';

export const mailboxIdSchema = z.uuid({ version: 'v7' }).brand<'MailboxId'>();
export type MailboxId = z.infer<typeof mailboxIdSchema>;
