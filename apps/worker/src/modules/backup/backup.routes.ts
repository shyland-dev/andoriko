import type { BackupList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { requireRole, requireUser, type UserEnv } from '../auth/require-user';
import { listBackups } from './backup.repository';
import { startBackup } from './backup.service';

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
  });
