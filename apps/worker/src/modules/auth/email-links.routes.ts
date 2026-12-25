import {
  passwordResetRequestSchema,
  passwordResetSchema,
  recoveryEmailConfirmationSchema,
  recoveryEmailRequestSchema,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { toLoggableError } from '../../db/loggable-error';
import { registerNetworkAttempt } from './auth.service';
import { confirmRecoveryEmail, removeRecoveryEmail } from './email-links.repository';
import {
  completePasswordReset,
  limitPasswordReset,
  requestRecoveryEmail,
  sendPasswordReset,
} from './email-links.service';
import { requireConfirmedIdentity, requireUser, type UserEnv } from './require-user';
import { clientOf, rejectTooManyAttempts } from './responses';
import { hashSecret } from './secrets';

const invalidLink = () => new HttpError(404, 'invalid_link', 'Link vencido ou já usado');

/** E-mail de recuperação da própria conta. */
export const recoveryEmailRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .put('/', requireConfirmedIdentity, smallBody, async (context) => {
    const request = await readJson(context, recoveryEmailRequestSchema);
    const { appUrl } = context.get('config');
    const result = await requestRecoveryEmail(context.env, appUrl, context.get('user').id, request);
    switch (result.outcome) {
      case 'sent':
        return context.body(null, 204);
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'local_address':
        throw new HttpError(409, 'local_address', 'O endereço é desta instalação');
      case 'not_sent':
        throw new HttpError(502, 'email_not_sent', 'O e-mail não saiu');
    }
  })
  .delete('/', requireConfirmedIdentity, async (context) => {
    await removeRecoveryEmail(context.env.DB, context.get('user').id);
    return context.body(null, 204);
  });

/** Sem sessão: o link pode ser aberto em outro aparelho. */
export const recoveryEmailConfirmationRoutes = new Hono<AppEnv>().post(
  '/',
  smallBody,
  async (context) => {
    const { token } = await readJson(context, recoveryEmailConfirmationSchema);
    const { address } = clientOf(context);
    const blocked = await registerNetworkAttempt(context.env.DB, 'link', address);
    if (blocked) return rejectTooManyAttempts(context, blocked);
    if (!(await confirmRecoveryEmail(context.env.DB, hashSecret(token), Date.now()))) {
      throw invalidLink();
    }
    return context.body(null, 204);
  },
);

export const passwordResetRoutes = new Hono<AppEnv>()
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, passwordResetRequestSchema);
    const { address } = clientOf(context);
    const blocked = await limitPasswordReset(context.env.DB, request.email, address);
    if (blocked) return rejectTooManyAttempts(context, blocked);
    context.executionCtx.waitUntil(
      sendPasswordReset(context.env, context.get('config').appUrl, request).catch(
        (error: unknown) => {
          console.error('O pedido para trocar a senha falhou:', toLoggableError(error));
        },
      ),
    );
    return context.body(null, 204);
  })
  .post('/complete', smallBody, async (context) => {
    const request = await readJson(context, passwordResetSchema);
    const { address } = clientOf(context);
    const result = await completePasswordReset(context.env.DB, request, address);
    switch (result.outcome) {
      case 'changed':
        return context.body(null, 204);
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'invalid_link':
        throw invalidLink();
    }
  });
