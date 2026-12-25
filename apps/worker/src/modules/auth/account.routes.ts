import {
  identityConfirmationSchema,
  passkeySignInSchema,
  passwordChangeSchema,
  profileSchema,
  type SessionList,
  type User,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import {
  endOtherSessions,
  endSession,
  listSessions,
  markSessionVerified,
  updatePassword,
  updateProfile,
} from './account.repository';
import { verifyIdentity } from './auth.service';
import { beginPasskeyConfirmation, relyingParty, verifyPasskey } from './passkey.service';
import { hashPassword } from './password';
import {
  assertConfirmedIdentity,
  requireConfirmedIdentity,
  requireUser,
  type UserEnv,
} from './require-user';
import { clientOf, rejectIdentity, rejectTooManyAttempts } from './responses';

/** Perfil, senha e sessões da própria conta. */
export const accountRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .put('/profile', smallBody, async (context) => {
    const profile = await readJson(context, profileSchema);
    const user = context.get('user');
    // O e-mail é usado para entrar. O nome não muda o acesso.
    if (profile.email !== user.email) assertConfirmedIdentity(context.get('session'));
    if (!(await updateProfile(context.env.DB, user.id, profile))) {
      throw new HttpError(409, 'email_taken', 'E-mail já usado por outra conta');
    }
    return context.json({ ...user, ...profile } satisfies User);
  })
  .put('/password', requireConfirmedIdentity, smallBody, async (context) => {
    const { password } = await readJson(context, passwordChangeSchema);
    const passwordHash = await hashPassword(password);
    const { id } = context.get('user');
    await updatePassword(context.env.DB, id, context.get('session').id, passwordHash);
    return context.body(null, 204);
  })
  .get('/sessions', async (context) => {
    const { id } = context.get('user');
    const current = context.get('session').id;
    const sessions = await listSessions(context.env.DB, id, current, Date.now());
    return context.json({ sessions } satisfies SessionList);
  })
  .delete('/sessions', async (context) => {
    await endOtherSessions(context.env.DB, context.get('user').id, context.get('session').id);
    return context.body(null, 204);
  })
  .delete('/sessions/:id', async (context) => {
    const { id } = context.req.param();
    if (!(await endSession(context.env.DB, context.get('user').id, id))) {
      throw new HttpError(404, 'not_found', 'Sessão não encontrada');
    }
    return context.body(null, 204);
  });

/** Confirma a identidade de quem já entrou, sem criar outra sessão. */
export const confirmationRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, identityConfirmationSchema);
    const { encryptionKey } = context.get('config');
    const store = { database: context.env.DB, encryptionKey };
    const { email } = context.get('user');
    const result = await verifyIdentity(store, { email, ...request }, clientOf(context).address);
    if (result.outcome !== 'verified') return rejectIdentity(context, result);
    await markSessionVerified(context.env.DB, context.get('session').id, Date.now());
    return context.body(null, 204);
  })
  .post('/passkey/options', async (context) => {
    const party = relyingParty(context.env.DB, context.get('config'));
    const { address } = clientOf(context);
    const result = await beginPasskeyConfirmation(party, context.get('user'), address);
    if (result.outcome === 'too_many_attempts') return rejectTooManyAttempts(context, result);
    return context.json(result.options);
  })
  .post('/passkey', smallBody, async (context) => {
    const { credential } = await readJson(context, passkeySignInSchema);
    const party = relyingParty(context.env.DB, context.get('config'));
    const { id } = context.get('user');
    // O desafio é desta pessoa, e a passkey também precisa ser.
    const owner = await verifyPasskey(party, credential, id);
    if (owner?.id !== id) {
      throw new HttpError(401, 'invalid_passkey', 'Passkey inválida ou expirada');
    }
    await markSessionVerified(context.env.DB, context.get('session').id, Date.now());
    return context.body(null, 204);
  });
