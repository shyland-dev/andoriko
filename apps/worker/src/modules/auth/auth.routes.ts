import { setupRequestSchema, signInRequestSchema, type SessionState } from '@andoriko/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { CookieOptions } from 'hono/utils/cookie';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';
import {
  getSessionState,
  SESSION_LIFETIME,
  setUpOwner,
  signIn,
  signOut,
  type SignedIn,
  type TooManyAttempts,
} from './auth.service';

/** O navegador só aceita `__Host-` com `Secure`, `Path=/` e sem domínio. */
const SESSION_COOKIE = '__Host-andoriko_session';
const COOKIE_OPTIONS = {
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'Strict',
} as const satisfies CookieOptions;

const smallBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: () => {
    throw new HttpError(413, 'request_too_large', 'Dados grandes demais');
  },
});

/** Preenchido pelo Cloudflare. Quem chama não consegue escolher o valor. */
function clientAddress(context: Context<AppEnv>): string {
  return context.req.header('CF-Connecting-IP') ?? 'unknown';
}

function respondSignedIn(context: Context<AppEnv>, { user, token }: SignedIn): Response {
  setCookie(context, SESSION_COOKIE, token, {
    ...COOKIE_OPTIONS,
    maxAge: SESSION_LIFETIME / 1000,
  });
  return context.json({ status: 'signed_in', user } satisfies SessionState);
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
      return respondSignedIn(context, result);
    case 'too_many_attempts':
      return rejectTooManyAttempts(context, result);
    case 'invalid_code':
      throw new HttpError(403, 'invalid_setup_code', 'Código de configuração inválido');
    case 'closed':
      throw new HttpError(409, 'setup_closed', 'A instalação já foi configurada');
  }
});

export const sessionRoutes = new Hono<AppEnv>()
  .get('/', async (context) =>
    context.json(await getSessionState(context.env.DB, getCookie(context, SESSION_COOKIE))),
  )
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, signInRequestSchema);
    const result = await signIn(context.env.DB, request, clientAddress(context));
    switch (result.outcome) {
      case 'signed_in':
        return respondSignedIn(context, result);
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'invalid_credentials':
        throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha incorretos');
    }
  })
  .delete('/', async (context) => {
    const token = getCookie(context, SESSION_COOKIE);
    if (token !== undefined) await signOut(context.env.DB, token);
    deleteCookie(context, SESSION_COOKIE, COOKIE_OPTIONS);
    return context.body(null, 204);
  });
