import { backupIdSchema, type BackupList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import {
  requireConfirmedIdentity,
  requireRole,
  requireUser,
  type UserEnv,
} from '../auth/require-user';
import { recordDownload, findBackup, listBackups, type StoredBackup } from './backup.repository';
import { startBackup } from './backup.service';
import { fileNameOf, streamBackup } from './download-backup';

async function findComplete(database: D1Database, id: string): Promise<StoredBackup> {
  const parsed = backupIdSchema.safeParse(id);
  const backup = parsed.success ? await findBackup(database, parsed.data) : undefined;
  if (backup?.status !== 'complete') throw new HttpError(404, 'not_found', 'Backup não encontrado');
  return backup;
}

export const backupRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) =>
    context.json({ backups: await listBackups(context.env.DB) } satisfies BackupList),
  )
  // Com uma em andamento, não há o que fazer: a tela já mostra essa.
  .post('/', async (context) => {
    await startBackup(context.env, 'manual', Date.now(), context.get('user'));
    return context.body(null, 204);
  })
  // O arquivo tem as mensagens de todas as caixas: só o dono baixa, e isso fica registrado.
  .use('/:id/download', requireRole('owner'), requireConfirmedIdentity)
  // O navegador baixa por um link, que não sabe pedir a identidade: a tela confere antes por aqui.
  .post('/:id/download', async (context) => {
    await findComplete(context.env.DB, context.req.param('id'));
    return context.body(null, 204);
  })
  .get('/:id/download', async (context) => {
    const backup = await findComplete(context.env.DB, context.req.param('id'));
    await recordDownload(context.env.DB, context.get('user'), backup);
    const { body, finished } = streamBackup(context.env, backup);
    context.executionCtx.waitUntil(finished);
    return context.body(body, 200, {
      'Content-Type': 'application/x-tar',
      'Content-Disposition': `attachment; filename="${fileNameOf(backup)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
  });
