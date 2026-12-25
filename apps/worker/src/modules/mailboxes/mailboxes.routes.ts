import { mailboxIdSchema, signatureRequestSchema, type MailboxList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { requireUser, type UserEnv } from '../auth/require-user';
import { listMailboxes, updateSignature } from './mailboxes.repository';

const notFound = () => new HttpError(404, 'not_found', 'Caixa não encontrada');

export const mailboxRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const mailboxes = await listMailboxes(context.env.DB, context.get('user').id);
    return context.json({ mailboxes } satisfies MailboxList);
  })
  .put('/:id/signature', smallBody, async (context) => {
    const id = mailboxIdSchema.safeParse(context.req.param('id'));
    if (!id.success) throw notFound();
    const { signature } = await readJson(context, signatureRequestSchema);
    const userId = context.get('user').id;
    if (!(await updateSignature(context.env.DB, userId, id.data, signature))) throw notFound();
    return context.body(null, 204);
  });
