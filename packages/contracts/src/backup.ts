import * as z from 'zod';

import './zod-config';

/** Por quantos dias uma cópia fica guardada. A última boa fica mesmo depois disso. */
export const BACKUP_DAYS = 7;

export const backupIdSchema = z.uuid({ version: 'v7' }).brand<'BackupId'>();
export type BackupId = z.infer<typeof backupIdSchema>;

export const backupTriggerSchema = z.enum(['automatic', 'manual']);
export type BackupTrigger = z.infer<typeof backupTriggerSchema>;

export const backupStatusSchema = z.enum(['running', 'complete', 'failed']);
export type BackupStatus = z.infer<typeof backupStatusSchema>;

/** Na ordem em que acontecem. */
export const backupPhaseSchema = z.enum([
  'messages',
  'tables',
  'files',
  'check_parts',
  'check_files',
]);
export type BackupPhase = z.infer<typeof backupPhaseSchema>;

/** `interrupted`: parou no meio. `damaged`: algo guardado está diferente ou faltando. */
export const backupFailureSchema = z.enum(['interrupted', 'damaged', 'error']);
export type BackupFailure = z.infer<typeof backupFailureSchema>;

export const backupSchema = z.strictObject({
  id: backupIdSchema,
  trigger: backupTriggerSchema,
  status: backupStatusSchema,
  phase: backupPhaseSchema,
  startedAt: z.int(),
  finishedAt: z.int().nullable(),
  failure: backupFailureSchema.nullable(),
  /** Itens diferentes ou faltando na conferência. */
  damaged: z.int(),
  messages: z.int(),
  files: z.int(),
  bytes: z.int(),
});
export type Backup = z.infer<typeof backupSchema>;

/** `GET /api/backups`, das mais novas para as mais antigas. */
export const backupListSchema = z.strictObject({ backups: z.array(backupSchema) });
export type BackupList = z.infer<typeof backupListSchema>;
