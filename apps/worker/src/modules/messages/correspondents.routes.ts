import type { CorrespondentList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { requireUser, type UserEnv } from '../auth/require-user';
import { listCorrespondents } from './correspondents.repository';

export const correspondentRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const correspondents = await listCorrespondents(context.env.DB, context.get('user').id);
    return context.json({ correspondents } satisfies CorrespondentList);
  });
