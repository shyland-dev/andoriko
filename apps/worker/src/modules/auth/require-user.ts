import type { User } from '@andoriko/contracts';
import { defineMiddleware } from 'hono/handler';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { findActiveSession } from './auth.service';
import { readSessionCookie } from './session-cookie';

/** Uma sessão esquecida aberta não basta para mexer na segurança da conta. */
export const RECENT_SIGN_IN = 15 * 60_000;

export interface UserEnv extends AppEnv {
  Variables: AppEnv['Variables'] & { user: User; signedInAt: number };
}

/** Recusa quem não entrou. As rotas seguintes leem a pessoa em `context.get('user')`. */
export const requireUser = defineMiddleware<UserEnv>(async (context, next) => {
  const session = await findActiveSession(context.env.DB, readSessionCookie(context));
  if (session === undefined) throw new HttpError(401, 'not_signed_in', 'Entre para continuar');
  context.set('user', session.user);
  context.set('signedInAt', session.createdAt);
  await next();
});

/** Usado depois de `requireUser`, nas ações sensíveis. */
export const requireRecentSignIn = defineMiddleware<UserEnv>(async (context, next) => {
  if (Date.now() - context.get('signedInAt') > RECENT_SIGN_IN) {
    throw new HttpError(403, 'recent_sign_in_required', 'Entre de novo para continuar');
  }
  await next();
});
