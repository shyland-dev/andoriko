import { overviewQuerySchema } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireRole, requireUser, type UserEnv } from '../auth/require-user';
import { findRecipient, readOverview, reopenDelivery } from './overview.repository';

/** Como a instalação está, para dono e admin. Só contagens e endereços, sem nada das mensagens. */
export const overviewRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) => {
    const query = overviewQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new HttpError(400, 'invalid_request', 'Parâmetros inválidos');
    return context.json(await readOverview(context.env.DB, Date.now(), query.data.offset));
  })
  // Repetir não duplica: a mensagem usa o id da entrega. Se a fila falhar aqui, o cron a devolve.
  .post('/failed-deliveries/:id/retry', async (context) => {
    const deliveryId = context.req.param('id');
    const recipient = await findRecipient(context.env.DB, deliveryId);
    if (recipient === undefined) {
      throw new HttpError(404, 'not_found', 'Entrega não encontrada');
    }
    if (await reopenDelivery(context.env.DB, context.get('user'), deliveryId, recipient)) {
      await context.env.INBOUND.send({ deliveryId });
    }
    return context.body(null, 204);
  });
