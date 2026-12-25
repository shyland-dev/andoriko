import type { AccountOpened } from '@andoriko/contracts';
import type { Context } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import {
  SESSION_LIFETIME,
  type AccountOpened as OpenedResult,
  type Client,
  type IdentityFailure,
  type TooManyAttempts,
} from './auth.service';
import { writeSessionCookie } from './session-cookie';

/** O endereço é preenchido pelo Cloudflare: quem chama não consegue escolher o valor. */
export function clientOf<E extends AppEnv>(context: Context<E>): Client {
  return {
    address: context.req.header('CF-Connecting-IP') ?? 'unknown',
    userAgent: context.req.header('User-Agent') ?? '',
  };
}

/** Conta criada ou recuperada: já entra, e a chave de recuperação aparece esta única vez. */
export function respondOpened(context: Context<AppEnv>, result: OpenedResult): Response {
  writeSessionCookie(context, result.token, SESSION_LIFETIME);
  const { user, recoveryKey } = result;
  return context.json({ user, recoveryKey } satisfies AccountOpened);
}

export const accountDisabled = () =>
  new HttpError(403, 'account_disabled', 'Esta conta está desativada');

export function rejectTooManyAttempts<E extends AppEnv>(
  context: Context<E>,
  result: TooManyAttempts,
): never {
  context.header('Retry-After', result.retryAfterSeconds.toString());
  throw new HttpError(429, 'too_many_attempts', 'Muitas tentativas');
}

export function rejectIdentity<E extends AppEnv>(
  context: Context<E>,
  result: IdentityFailure,
): never {
  switch (result.outcome) {
    case 'too_many_attempts':
      return rejectTooManyAttempts(context, result);
    case 'account_disabled':
      throw accountDisabled();
    case 'invalid_credentials':
      throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha incorretos');
    case 'second_factor_required':
      throw new HttpError(401, 'second_factor_required', 'Informe o código de verificação');
    case 'invalid_second_factor':
      throw new HttpError(401, 'invalid_second_factor', 'Código de verificação incorreto');
  }
}
