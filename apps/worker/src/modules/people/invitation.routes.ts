import {
  invitationAcceptSchema,
  invitationRequestSchema,
  type Invitation,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { registerNetworkAttempt } from '../auth/auth.service';
import { clientOf, rejectTooManyAttempts, respondOpened } from '../auth/responses';
import { hashSecret } from '../auth/secrets';
import { findUsableInvite } from './invites.repository';
import { acceptInvitation } from './invites.service';

const invalidInvite = () => new HttpError(404, 'invalid_invite', 'Convite vencido ou já usado');

/** Para quem recebeu o link, ainda sem conta. O token vem no corpo, e nunca no endereço. */
export const invitationRoutes = new Hono<AppEnv>()
  .post('/', smallBody, async (context) => {
    const { token } = await readJson(context, invitationRequestSchema);
    const { address } = clientOf(context);
    const blocked = await registerNetworkAttempt(context.env.DB, 'invite', address);
    if (blocked) return rejectTooManyAttempts(context, blocked);
    const invite = await findUsableInvite(context.env.DB, hashSecret(token), Date.now());
    if (invite === undefined) throw invalidInvite();
    return context.json({ name: invite.name } satisfies Invitation);
  })
  .post('/accept', smallBody, async (context) => {
    const request = await readJson(context, invitationAcceptSchema);
    const result = await acceptInvitation(context.env.DB, request, clientOf(context));
    switch (result.outcome) {
      case 'signed_in':
        return respondOpened(context, result);
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'invalid_invite':
        throw invalidInvite();
      case 'email_taken':
        throw new HttpError(409, 'email_taken', 'E-mail já usado por outra conta');
    }
  });
