import {
  INVITE_DAYS,
  inviteIdSchema,
  userIdSchema,
  type InvitationAccept,
  type InviteCreated,
  type InviteRequest,
  type User,
} from '@andoriko/contracts';

import { newId } from '../../ids';
import {
  registerNetworkAttempt,
  startSession,
  type AccountOpened,
  type Client,
  type TooManyAttempts,
} from '../auth/auth.service';
import { hashPassword } from '../auth/password';
import { createRecoveryKey, createSessionToken, hashSecret } from '../auth/secrets';
import { acceptInvite, findUsableInvite, insertInvite } from './invites.repository';

const DAY = 24 * 60 * 60_000;

export async function createInvite(
  database: D1Database,
  actor: User,
  { name, role }: InviteRequest,
): Promise<InviteCreated> {
  const token = createSessionToken();
  const invite = {
    id: inviteIdSchema.parse(newId()),
    name,
    role,
    expiresAt: Date.now() + INVITE_DAYS * DAY,
  };
  await insertInvite(database, actor, { ...invite, tokenHash: hashSecret(token) });
  return { invite, token };
}

export type AcceptResult =
  AccountOpened | TooManyAttempts | { outcome: 'invalid_invite' } | { outcome: 'email_taken' };

export async function acceptInvitation(
  database: D1Database,
  { token, name, email, password }: InvitationAccept,
  client: Client,
): Promise<AcceptResult> {
  const blocked = await registerNetworkAttempt(database, 'invite', client.address);
  if (blocked) return blocked;
  const tokenHash = hashSecret(token);
  const invite = await findUsableInvite(database, tokenHash, Date.now());
  if (invite === undefined) return { outcome: 'invalid_invite' };

  const user: User = {
    id: userIdSchema.parse(newId()),
    name,
    email,
    role: invite.role,
    picture: null,
  };
  const recoveryKey = createRecoveryKey();
  const created = await acceptInvite(database, tokenHash, {
    ...user,
    passwordHash: await hashPassword(password),
    recoveryKeyHash: hashSecret(recoveryKey),
    createdAt: Date.now(),
  });
  if (created) return { ...(await startSession(database, user, client)), recoveryKey };
  const isOpen = (await findUsableInvite(database, tokenHash, Date.now())) !== undefined;
  return { outcome: isOpen ? 'email_taken' : 'invalid_invite' };
}
