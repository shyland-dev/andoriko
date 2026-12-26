import { hasRole, type Role, type User } from '@andoriko/contracts';
import { defineMiddleware } from 'hono/handler';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import type { StoredSession } from './auth.repository';
import { findActiveSession } from './auth.service';
import { readSessionCookie } from './session-cookie';

/** Uma sessão esquecida aberta não basta para mexer na segurança da conta. */
export const CONFIRMATION_LIFETIME = 15 * 60_000;

export interface UserEnv extends AppEnv {
  Variables: AppEnv['Variables'] & { user: User; session: StoredSession };
}

/** Recusa quem não entrou. As rotas seguintes leem a pessoa em `context.get('user')`. */
export const requireUser = defineMiddleware<UserEnv>(async (context, next) => {
  const session = await findActiveSession(context.env.DB, readSessionCookie(context));
  if (session === undefined) throw new HttpError(401, 'not_signed_in', 'Entre para continuar');
  context.set('user', session.user);
  context.set('session', session);
  await next();
});

export const roleRequired = () =>
  new HttpError(403, 'role_required', 'Seu papel não permite esta ação');

/** Usado depois de `requireUser`, nas rotas de administração. */
export const requireRole = (minimum: Role) =>
  defineMiddleware<UserEnv>(async (context, next) => {
    if (!hasRole(context.get('user'), minimum)) throw roleRequired();
    await next();
  });

export function assertConfirmedIdentity({ verifiedAt }: StoredSession): void {
  if (Date.now() - verifiedAt > CONFIRMATION_LIFETIME) {
    throw new HttpError(403, 'confirmation_required', 'Confirme sua identidade para continuar');
  }
}

/** Usado depois de `requireUser`, nas ações sensíveis. */
export const requireConfirmedIdentity = defineMiddleware<UserEnv>(async (context, next) => {
  assertConfirmedIdentity(context.get('session'));
  await next();
});
