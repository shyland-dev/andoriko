import {
  passkeyRegistrationSchema,
  passkeySignInSchema,
  type PasskeyList,
  type SessionState,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import type { AppEnv } from '../../app';
import type { Config } from '../../config';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { clientAddress, rejectTooManyAttempts } from './attempts-response';
import { SESSION_LIFETIME } from './auth.service';
import { deletePasskey, listPasskeys } from './passkey.repository';
import {
  beginPasskeyRegistration,
  beginPasskeySignIn,
  registerPasskey,
  signInWithPasskey,
  type RelyingParty,
} from './passkey.service';
import { requireRecentSignIn, requireUser, type UserEnv } from './require-user';
import { writeSessionCookie } from './session-cookie';

function relyingParty(database: D1Database, { appUrl }: Config): RelyingParty {
  return { database, appUrl };
}

/** Passkeys da própria conta. */
export const passkeyRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const passkeys = await listPasskeys(context.env.DB, context.get('user').id);
    return context.json({ passkeys } satisfies PasskeyList);
  })
  .post('/options', requireRecentSignIn, async (context) =>
    context.json(
      await beginPasskeyRegistration(
        relyingParty(context.env.DB, context.get('config')),
        context.get('user'),
      ),
    ),
  )
  .post('/', requireRecentSignIn, smallBody, async (context) => {
    const request = await readJson(context, passkeyRegistrationSchema);
    const outcome = await registerPasskey(
      relyingParty(context.env.DB, context.get('config')),
      context.get('user'),
      request,
    );
    switch (outcome) {
      case 'registered':
        return context.body(null, 204);
      case 'invalid':
        throw new HttpError(400, 'invalid_passkey', 'Passkey inválida ou expirada');
      case 'duplicate':
        throw new HttpError(409, 'passkey_exists', 'Passkey já cadastrada');
    }
  })
  .delete('/:id', requireRecentSignIn, async (context) => {
    const { id } = context.req.param();
    if (!(await deletePasskey(context.env.DB, context.get('user').id, id))) {
      throw new HttpError(404, 'not_found', 'Passkey não encontrada');
    }
    return context.body(null, 204);
  });

/** Entrada com passkey. Já vale por dois fatores, então não pede o código do aplicativo. */
export const passkeySessionRoutes = new Hono<AppEnv>()
  .post('/options', async (context) => {
    const result = await beginPasskeySignIn(
      relyingParty(context.env.DB, context.get('config')),
      clientAddress(context),
    );
    if (result.outcome === 'too_many_attempts') return rejectTooManyAttempts(context, result);
    return context.json(result.options);
  })
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, passkeySignInSchema);
    const result = await signInWithPasskey(
      relyingParty(context.env.DB, context.get('config')),
      request,
    );
    if (result.outcome === 'invalid_passkey') {
      throw new HttpError(401, 'invalid_passkey', 'Passkey inválida ou expirada');
    }
    writeSessionCookie(context, result.token, SESSION_LIFETIME);
    return context.json({ status: 'signed_in', user: result.user } satisfies SessionState);
  });
