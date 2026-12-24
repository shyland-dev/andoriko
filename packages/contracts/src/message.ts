import * as z from 'zod';

export const messageIdSchema = z.uuid({ version: 'v7' }).brand<'MessageId'>();
export type MessageId = z.infer<typeof messageIdSchema>;

export const threadIdSchema = z.uuid({ version: 'v7' }).brand<'ThreadId'>();
export type ThreadId = z.infer<typeof threadIdSchema>;
