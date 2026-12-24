import { Hono } from 'hono';

import { loadConfig, type Config } from './config';
import type { Env } from './env';
import { handleError, handleNotFound } from './http/errors';
import { requireSameOrigin } from './http/same-origin';
import { accountRoutes, confirmationRoutes } from './modules/auth/account.routes';
import { recoveryRoutes, sessionRoutes, setupRoutes } from './modules/auth/auth.routes';
import { passkeyRoutes, passkeySessionRoutes } from './modules/auth/passkey.routes';
import { securityRoutes } from './modules/auth/security.routes';
import { healthRoutes } from './modules/health/health.routes';

export interface AppEnv {
  Bindings: Env;
  Variables: { config: Config };
}

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('/api/*', async (context, next) => {
    context.set('config', loadConfig(context.env));
    context.header('Cache-Control', 'no-store');
    await next();
  });
  app.use('/api/*', requireSameOrigin);
  app.route('/api/account', accountRoutes);
  app.route('/api/account/confirmation', confirmationRoutes);
  app.route('/api/account/passkeys', passkeyRoutes);
  app.route('/api/account', securityRoutes);
  app.route('/api/health', healthRoutes);
  app.route('/api/recovery', recoveryRoutes);
  app.route('/api/session', sessionRoutes);
  app.route('/api/session/passkey', passkeySessionRoutes);
  app.route('/api/setup', setupRoutes);

  app.notFound(handleNotFound);
  app.onError(handleError);
  return app;
}
