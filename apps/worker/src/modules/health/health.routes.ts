import { Hono } from 'hono';

import type { AppEnv } from '../../app';
import { getHealth } from './health.service';

export const healthRoutes = new Hono<AppEnv>().get('/', async (context) => {
  const health = await getHealth(context.env);
  context.header('Cache-Control', 'no-store');
  return context.json(health, health.status === 'ok' ? 200 : 503);
});
