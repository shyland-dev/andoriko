import * as z from 'zod';

import './zod-config';

export const messageIdSchema = z.uuid({ version: 'v7' }).brand<'MessageId'>();
export type MessageId = z.infer<typeof messageIdSchema>;
