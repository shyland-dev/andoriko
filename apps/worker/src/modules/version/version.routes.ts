import { Hono } from 'hono';

import { requireRole, requireUser, type UserEnv } from '../auth/require-user';
import { getVersion } from './version.service';

/** Só para dono e admin: a versão ajudaria quem procura uma falha conhecida. */
export const versionRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) => context.json(await getVersion(context.env)));
