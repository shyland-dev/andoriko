import type { MailboxList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { requireUser, type UserEnv } from '../auth/require-user';
import { listMailboxes } from './mailboxes.repository';

export const mailboxRoutes = new Hono<UserEnv>().use(requireUser).get('/', async (context) => {
  const mailboxes = await listMailboxes(context.env.DB, context.get('user').id);
  return context.json({ mailboxes } satisfies MailboxList);
});
