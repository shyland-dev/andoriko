import { blockRequestSchema, filterIdSchema, filterRequestSchema } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import type { UserEnv } from '../auth/require-user';
import { findOwnMailbox } from '../mailboxes/own-mailbox';
import {
  createFilter,
  listRules,
  previewFilter,
  removeFilter,
  setBlocked,
  updateFilter,
} from './filters.repository';

const notFound = () => new HttpError(404, 'not_found', 'Filtro não encontrado');
const limitReached = () => new HttpError(409, 'limit_reached', 'Limite da caixa atingido');

function parseFilterId(value: string) {
  const id = filterIdSchema.safeParse(value);
  if (!id.success) throw notFound();
  return id.data;
}

/** Em `/api/mailboxes/:id`. Vale para todos os que acessam a caixa: por isso fica em Atividades. */
export const filterRoutes = new Hono<UserEnv>()
  .get('/rules', async (context) => {
    const { id } = await findOwnMailbox(context);
    return context.json(await listRules(context.env.DB, id));
  })
  // `POST` para o que o filtro procura não aparecer em log.
  .post('/filter-preview', smallBody, async (context) => {
    const { id } = await findOwnMailbox(context);
    const request = await readJson(context, filterRequestSchema);
    return context.json(await previewFilter(context.env.DB, id, request));
  })
  .post('/filters', smallBody, async (context) => {
    const mailbox = await findOwnMailbox(context);
    const request = await readJson(context, filterRequestSchema);
    const id = await createFilter(context.env.DB, context.get('user'), mailbox, request);
    if (id === undefined) throw limitReached();
    return context.json({ id }, 201);
  })
  .put('/filters/:filterId', smallBody, async (context) => {
    const mailbox = await findOwnMailbox(context);
    const id = parseFilterId(context.req.param('filterId'));
    const request = await readJson(context, filterRequestSchema);
    const user = context.get('user');
    if (!(await updateFilter(context.env.DB, user, mailbox, id, request))) throw notFound();
    return context.body(null, 204);
  })
  .delete('/filters/:filterId', async (context) => {
    const mailbox = await findOwnMailbox(context);
    const id = parseFilterId(context.req.param('filterId'));
    await removeFilter(context.env.DB, context.get('user'), mailbox, id);
    return context.body(null, 204);
  })
  .put('/blocked-senders', smallBody, async (context) => {
    const mailbox = await findOwnMailbox(context);
    const { sender, isBlocked } = await readJson(context, blockRequestSchema);
    const user = context.get('user');
    if (!(await setBlocked(context.env.DB, user, mailbox, sender, isBlocked))) throw limitReached();
    return context.body(null, 204);
  });
