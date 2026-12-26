import { BACKUP_DAYS } from '@andoriko/contracts';

import type { Env } from '../../env';
import { deleteParts, FILE_PREFIX } from './backup-storage';
import {
  deleteBackup,
  forgetFiles,
  forgetParts,
  hasAccounts,
  listExpired,
  listFailedWithParts,
  listUnusedBackupFiles,
  readLatest,
} from './backup.repository';
import { endWithFailure, startBackup } from './backup.service';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Bem mais do que as tentativas da fila levam: depois disso, ela não volta sozinha. */
const MAX_SILENCE = HOUR;
const RETRY_AFTER = 6 * HOUR;
/** O resto fica para a próxima passada. */
const CLEANUP_BATCH = 1_000;

async function removeOld(env: Env, now: number): Promise<void> {
  for (const id of await listFailedWithParts(env.DB)) {
    await deleteParts(env, id);
    await forgetParts(env.DB, id);
  }
  const { complete } = await readLatest(env.DB);
  for (const id of await listExpired(env.DB, now - BACKUP_DAYS * DAY, complete?.id)) {
    await deleteParts(env, id);
    await deleteBackup(env.DB, id);
  }
  const unused = await listUnusedBackupFiles(env.DB, CLEANUP_BATCH);
  if (unused.length === 0) return;
  // O registro sai por último: se o R2 falhar, a próxima passada tenta de novo.
  await env.BACKUP.delete(unused.map((key) => `${FILE_PREFIX}${key}`));
  await forgetFiles(env.DB, unused);
}

/** Encerra a cópia que parou, começa a do dia e apaga as vencidas. */
export async function maintainBackups(env: Env, now: number): Promise<void> {
  const { latest } = await readLatest(env.DB);
  if (latest?.status === 'running') {
    if (latest.changedAt < now - MAX_SILENCE) await endWithFailure(env, latest.id, 'interrupted');
    return;
  }
  await removeOld(env, now);
  const wait = latest?.status === 'failed' ? RETRY_AFTER : DAY;
  if (latest !== undefined && latest.startedAt > now - wait) return;
  if (await hasAccounts(env.DB)) await startBackup(env, 'automatic', now);
}
