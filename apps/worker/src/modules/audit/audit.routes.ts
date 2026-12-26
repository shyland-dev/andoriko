import { activityListQuerySchema } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireRole, requireUser, type UserEnv } from '../auth/require-user';
import { listActivities } from './audit.repository';

/** O que foi feito na administração. Só leitura: ninguém apaga o registro pela API. */
export const activityRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) => {
    const query = activityListQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new HttpError(400, 'invalid_request', 'Parâmetros inválidos');
    return context.json(await listActivities(context.env.DB, query.data.cursor));
  });
