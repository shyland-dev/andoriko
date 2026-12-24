import {
  recoveryRequestSchema,
  setupRequestSchema,
  signInRequestSchema,
  type AccountOpened,
  type SessionState,
} from '@andoriko/contracts';
import { Hono, type Context } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import {
  getSessionState,
  recoverAccount,
  SESSION_LIFETIME,
  setUpOwner,
  signIn,
  signOut,
  type AccountOpened as OpenedResult,
  type TooManyAttempts,
} from './auth.service';
import { clearSessionCookie, readSessionCookie, writeSessionCookie } from './session-cookie';

/** Preenchido pelo Cloudflare. Quem chama não consegue escolher o valor. */
function clientAddress(context: Context<AppEnv>): string {
  return context.req.header('CF-Connecting-IP') ?? 'unknown';
}

function respondOpened(context: Context<AppEnv>, result: OpenedResult): Response {
  writeSessionCookie(context, result.token, SESSION_LIFETIME);
  const { user, recoveryKey } = result;
  return context.json({ user, recoveryKey } satisfies AccountOpened);
}

function rejectTooManyAttempts(context: Context<AppEnv>, result: TooManyAttempts): never {
  context.header('Retry-After', result.retryAfterSeconds.toString());
  throw new HttpError(429, 'too_many_attempts', 'Muitas tentativas');
}

export const setupRoutes = new Hono<AppEnv>().post('/', smallBody, async (context) => {
  const request = await readJson(context, setupRequestSchema);
  const { setupCode } = context.get('config');
  const result = await setUpOwner(context.env.DB, request, setupCode, clientAddress(context));
  switch (result.outcome) {
    case 'signed_in':
      return respondOpened(context, result);
    case 'too_many_attempts':
      return rejectTooManyAttempts(context, result);
    case 'invalid_code':
      throw new HttpError(403, 'invalid_setup_code', 'Código de configuração inválido');
    case 'closed':
      throw new HttpError(409, 'setup_closed', 'A instalação já foi configurada');
  }
});

export const recoveryRoutes = new Hono<AppEnv>().post('/', smallBody, async (context) => {
  const request = await readJson(context, recoveryRequestSchema);
  const result = await recoverAccount(context.env.DB, request, clientAddress(context));
  switch (result.outcome) {
    case 'signed_in':
      return respondOpened(context, result);
    case 'too_many_attempts':
      return rejectTooManyAttempts(context, result);
    case 'invalid_recovery_key':
      throw new HttpError(401, 'invalid_recovery_key', 'E-mail ou chave incorretos');
  }
});

export const sessionRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await getSessionState(context.env.DB, readSessionCookie(context))),
  )
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, signInRequestSchema);
    const { encryptionKey } = context.get('config');
    const store = { database: context.env.DB, encryptionKey };
    const result = await signIn(store, request, clientAddress(context));
    switch (result.outcome) {
      case 'signed_in':
        writeSessionCookie(context, result.token, SESSION_LIFETIME);
        return context.json({ status: 'signed_in', user: result.user } satisfies SessionState);
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'invalid_credentials':
        throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha incorretos');
      case 'second_factor_required':
        throw new HttpError(401, 'second_factor_required', 'Informe o código de verificação');
      case 'invalid_second_factor':
        throw new HttpError(401, 'invalid_second_factor', 'Código de verificação incorreto');
    }
  })
  .delete('/', async (context) => {
    const token = readSessionCookie(context);
    if (token !== undefined) await signOut(context.env.DB, token);
    clearSessionCookie(context);
    return context.body(null, 204);
  });
