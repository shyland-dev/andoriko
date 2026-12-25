import * as z from 'zod';

import './zod-config';

/** Quanto é preciso para uma mensagem ir sozinha para o spam. `off` não move nada. */
export const spamLevelSchema = z.enum(['off', 'low', 'normal', 'high']);
export type SpamLevel = z.infer<typeof spamLevelSchema>;

/** Por que ela foi, do motivo mais forte ao mais fraco. */
export const spamReasonSchema = z.enum([
  /** Vai mesmo com o filtro de spam desligado. */
  'blocked',
  'sender',
  'own_address',
  'failed_check',
  'words',
  'hidden_address',
  'risky_file',
  'unverified',
  'reply_elsewhere',
]);
export type SpamReason = z.infer<typeof spamReasonSchema>;

/** `PUT /api/mailboxes/:id/spam-level` */
export const spamLevelRequestSchema = z.strictObject({ level: spamLevelSchema });
export type SpamLevelRequest = z.infer<typeof spamLevelRequestSchema>;
