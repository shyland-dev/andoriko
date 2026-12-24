import { totpConfirmationSchema, type RecoveryCodes, type RecoveryKey } from '@andoriko/contracts';
import { Hono, type Context } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { requireRecentSignIn, requireUser, type UserEnv } from './require-user';
import {
  beginTotp,
  confirmTotp,
  disableTotp,
  getSecurity,
  renewRecoveryCodes,
  renewRecoveryKey,
  type SecretStore,
} from './second-factor.service';

function secretStore(context: Context<UserEnv>): SecretStore {
  return { database: context.env.DB, encryptionKey: context.get('config').encryptionKey };
}

/** Segurança da própria conta. Toda alteração exige ter entrado há pouco. */
export const securityRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/security', async (context) =>
    context.json(await getSecurity(context.env.DB, context.get('user').id)),
  )
  .post('/totp', requireRecentSignIn, async (context) => {
    const enrollment = await beginTotp(secretStore(context), context.get('user'));
    if (enrollment === undefined) {
      throw new HttpError(409, 'totp_already_enabled', 'A verificação já está ativa');
    }
    return context.json(enrollment);
  })
  .post('/totp/confirm', requireRecentSignIn, smallBody, async (context) => {
    const { code } = await readJson(context, totpConfirmationSchema);
    const codes = await confirmTotp(secretStore(context), context.get('user').id, code);
    if (codes === undefined) {
      throw new HttpError(400, 'invalid_second_factor', 'Código de verificação incorreto');
    }
    return context.json({ recoveryCodes: codes } satisfies RecoveryCodes);
  })
  .delete('/totp', requireRecentSignIn, async (context) => {
    await disableTotp(context.env.DB, context.get('user').id);
    return context.body(null, 204);
  })
  .post('/recovery-codes', requireRecentSignIn, async (context) => {
    const codes = await renewRecoveryCodes(context.env.DB, context.get('user').id);
    if (codes === undefined) {
      throw new HttpError(409, 'totp_not_enabled', 'A verificação não está ativa');
    }
    return context.json({ recoveryCodes: codes } satisfies RecoveryCodes);
  })
  .post('/recovery-key', requireRecentSignIn, async (context) => {
    const recoveryKey = await renewRecoveryKey(context.env.DB, context.get('user').id);
    return context.json({ recoveryKey } satisfies RecoveryKey);
  });
