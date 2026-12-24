import type { Context } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import type { TooManyAttempts } from './auth.service';

/** Preenchido pelo Cloudflare. Quem chama não consegue escolher o valor. */
export function clientAddress<E extends AppEnv>(context: Context<E>): string {
  return context.req.header('CF-Connecting-IP') ?? 'unknown';
}

export function rejectTooManyAttempts<E extends AppEnv>(
  context: Context<E>,
  result: TooManyAttempts,
): never {
  context.header('Retry-After', result.retryAfterSeconds.toString());
  throw new HttpError(429, 'too_many_attempts', 'Muitas tentativas');
}
