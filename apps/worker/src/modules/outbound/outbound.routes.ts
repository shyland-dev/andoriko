import { CLIENT_HEADER, messageIdSchema } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireUser, type UserEnv } from '../auth/require-user';
import { readClientId } from '../live/client-id';
import { undoMessage } from './outbound.service';

export const outboxRoutes = new Hono<UserEnv>()
  .use(requireUser)
  /** Desfaz o envio. Só responde bem se a mensagem não saiu nem vai sair. */
  .delete('/:id', async (context) => {
    const id = messageIdSchema.safeParse(context.req.param('id'));
    if (!id.success) throw new HttpError(404, 'not_found', 'Mensagem não encontrada');
    const client = readClientId(context.req.header(CLIENT_HEADER));
    await undoMessage(context.env, context.get('user').id, id.data, client);
    return context.body(null, 204);
  });
