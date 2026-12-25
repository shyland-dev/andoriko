import { CLIENT_HEADER, messageIdSchema, type MessageId } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireUser, type UserEnv } from '../auth/require-user';
import { readClientId } from '../live/client-id';
import { sendNow, undoMessage } from './outbound.service';

function readId(value: string): MessageId {
  const id = messageIdSchema.safeParse(value);
  if (!id.success) throw new HttpError(404, 'not_found', 'Mensagem não encontrada');
  return id.data;
}

export const outboxRoutes = new Hono<UserEnv>()
  .use(requireUser)
  /** Desfaz o envio, e o rascunho volta. Só responde bem se a mensagem não saiu nem vai sair. */
  .delete('/:id', async (context) => {
    const id = readId(context.req.param('id'));
    const client = readClientId(context.req.header(CLIENT_HEADER));
    await undoMessage(context.env, context.get('user').id, id, client);
    return context.body(null, 204);
  })
  /** Envia agora o que estava agendado, falhou ou ficou em dúvida. */
  .post('/:id/send', async (context) => {
    await sendNow(context.env, context.get('user').id, readId(context.req.param('id')));
    return context.body(null, 204);
  });
