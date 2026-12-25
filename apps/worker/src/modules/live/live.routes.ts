import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireUser, type UserEnv } from '../auth/require-user';
import { readClientId } from './client-id';

export const liveRoutes = new Hono<UserEnv>().use(requireUser).get('/', (context) => {
  // O navegador manda o cookie em um WebSocket aberto por outro site, e o CORS não vale aqui.
  if (context.req.header('Origin') !== context.get('config').appUrl) {
    throw new HttpError(403, 'origin_not_allowed', 'Origem não permitida');
  }
  if (context.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    throw new HttpError(426, 'websocket_required', 'Use um WebSocket');
  }
  const url = new URL('https://live');
  const client = readClientId(context.req.query('client'));
  if (client !== undefined) url.searchParams.set('client', client);
  url.searchParams.set('session', context.get('session').id);
  const headers = { Upgrade: 'websocket' };
  return context.env.LIVE.getByName(context.get('user').id).fetch(url, { headers });
});
