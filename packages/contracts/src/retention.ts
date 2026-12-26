import * as z from 'zod';

import './zod-config';

/** As pastas que podem se esvaziar sozinhas. */
export const retentionFolderSchema = z.enum(['trash', 'spam']);
export type RetentionFolder = z.infer<typeof retentionFolderSchema>;

export const RETENTION_DAYS = [7, 30, 90] as const;
/** Dias desde que a mensagem entrou na pasta. `null`: nada é apagado sozinho. */
export const retentionDaysSchema = z.literal(RETENTION_DAYS).nullable();
export type RetentionDays = z.infer<typeof retentionDaysSchema>;

/** O corpo de `PUT /api/mailboxes/:id/retention` e da prévia dele, `retention-preview`. */
export const retentionRequestSchema = z.strictObject({
  folder: retentionFolderSchema,
  days: retentionDaysSchema,
});
export type RetentionRequest = z.infer<typeof retentionRequestSchema>;

/** Quantas mensagens já passaram do prazo e seriam apagadas logo. */
export const retentionPreviewSchema = z.strictObject({ count: z.int().min(0) });
export type RetentionPreview = z.infer<typeof retentionPreviewSchema>;
