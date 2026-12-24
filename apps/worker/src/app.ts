import { Hono } from 'hono';

import { loadConfig, type Config } from './config';
import type { Env } from './env';
import { handleError, handleNotFound } from './http/errors';
import { healthRoutes } from './modules/health/health.routes';

export interface AppEnv {
  Bindings: Env;
  Variables: { config: Config };
}

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('/api/*', async (context, next) => {
    context.set('config', loadConfig(context.env));
    await next();
  });
  app.route('/api/health', healthRoutes);

  app.notFound(handleNotFound);
  app.onError(handleError);
  return app;
}
