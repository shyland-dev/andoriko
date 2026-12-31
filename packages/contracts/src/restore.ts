import * as z from 'zod';

import { setupCodeSchema } from './auth';
import { backupIdSchema } from './backup';
import './zod-config';

/** Leva o token que `POST /api/restore` devolve. */
export const RESTORE_TOKEN_HEADER = 'Andoriko-Restore-Token';

/** `POST /api/restore`: o começo do `manifest.json` e o código de configuração. */
export const restoreRequestSchema = z.strictObject({
  code: setupCodeSchema,
  manifest: z.strictObject({
    format: z.int(),
    id: backupIdSchema,
    /** Última migration de quando a cópia foi feita. */
    schema: z.string().max(200),
    startedAt: z.int(),
    messages: z.int(),
    files: z.int(),
  }),
});
export type RestoreRequest = z.infer<typeof restoreRequestSchema>;

/** `PUT /api/restore/files?key=&md5=`. */
export const restoreFileQuerySchema = z.strictObject({
  key: z.string().regex(/^(inbound|messages|drafts|shared|pictures)\/[\w./-]{1,200}$/),
  md5: z.string().regex(/^[\da-f]{32}$/),
});

export const restoreResultSchema = z.strictObject({ messages: z.int(), files: z.int() });
export type RestoreResult = z.infer<typeof restoreResultSchema>;
