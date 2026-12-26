import * as z from 'zod';

import './zod-config';

/** Tamanho de uma mensagem importada. O Gmail aceita até 25 MB de anexos, que codificados crescem. */
export const MAX_IMPORT_SIZE = 35 * 1024 * 1024;

/** Para onde vai a mensagem que não diz de onde veio. */
export const importFolderSchema = z.enum(['archive', 'inbox']);
export type ImportFolder = z.infer<typeof importFolderSchema>;

/** `POST /api/mailboxes/:id/messages?folder=`, com o original no corpo. */
export const importQuerySchema = z.strictObject({ folder: importFolderSchema });

export const importResultSchema = z.strictObject({
  /** `draft`: rascunhos não entram. */
  outcome: z.enum(['imported', 'duplicate', 'draft']),
});
export type ImportResult = z.infer<typeof importResultSchema>;
