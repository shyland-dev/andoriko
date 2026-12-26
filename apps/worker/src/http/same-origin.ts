import { defineMiddleware } from 'hono/handler';

import type { AppEnv } from '../app';
import { HttpError } from './errors';

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** Toda escrita precisa vir da própria interface. Junto com o SameSite, barra CSRF. */
export const requireSameOrigin = defineMiddleware<AppEnv>(async (context, next) => {
  const isWrite = !READ_METHODS.includes(context.req.method);
  if (isWrite && context.req.header('Origin') !== context.get('config').appUrl) {
    throw new HttpError(403, 'origin_not_allowed', 'Origem não permitida');
  }
  await next();
});
