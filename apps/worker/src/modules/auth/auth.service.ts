import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import {
  userIdSchema,
  type SessionState,
  type SetupRequest,
  type SignInRequest,
  type User,
} from '@andoriko/contracts';
import { clientNetwork } from '@andoriko/core';

import { newId } from '../../ids';
import {
  clearAttempts,
  countAttempt,
  deleteSession,
  findSessionUser,
  findUserByEmail,
  hasUsers,
  insertFirstUser,
  insertSession,
} from './auth.repository';
import { hashPassword, verifyAgainstNobody, verifyPassword } from './password';

const MINUTE = 60_000;
export const SESSION_LIFETIME = 30 * 24 * 60 * MINUTE;
export const ATTEMPT_WINDOW = 15 * MINUTE;
export const ATTEMPT_LIMITS = { account: 10, network: 30, setup: 10 } as const;

type AttemptScope = keyof typeof ATTEMPT_LIMITS;

export interface TooManyAttempts {
  outcome: 'too_many_attempts';
  retryAfterSeconds: number;
}

export interface SignedIn {
  outcome: 'signed_in';
  user: User;
  token: string;
}

export type SetupResult =
  SignedIn | TooManyAttempts | { outcome: 'invalid_code' } | { outcome: 'closed' };

export type SignInResult = SignedIn | TooManyAttempts | { outcome: 'invalid_credentials' };

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function hashToken(token: string): string {
  return sha256(token).toString('base64url');
}

/** Conta a tentativa antes de conferir, para pedidos simultâneos não passarem do limite. */
async function registerAttempt(
  database: D1Database,
  scope: AttemptScope,
  subject: string,
): Promise<TooManyAttempts | undefined> {
  const now = Date.now();
  const { count, resetsAt } = await countAttempt(
    database,
    `${scope}:${subject}`,
    now,
    now + ATTEMPT_WINDOW,
  );
  if (count <= ATTEMPT_LIMITS[scope]) return undefined;
  return { outcome: 'too_many_attempts', retryAfterSeconds: Math.ceil((resetsAt - now) / 1000) };
}

async function startSession(database: D1Database, user: User): Promise<SignedIn> {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  await insertSession(database, {
    id: newId(),
    userId: user.id,
    tokenHash: hashToken(token),
    createdAt: now,
    expiresAt: now + SESSION_LIFETIME,
  });
  return { outcome: 'signed_in', user, token };
}

export async function getSessionState(
  database: D1Database,
  token: string | undefined,
): Promise<SessionState> {
  if (token !== undefined) {
    const user = await findSessionUser(database, hashToken(token), Date.now());
    if (user !== undefined) return { status: 'signed_in', user };
  }
  return { status: (await hasUsers(database)) ? 'signed_out' : 'setup' };
}

export async function setUpOwner(
  database: D1Database,
  request: SetupRequest,
  expectedCode: string | undefined,
  address: string,
): Promise<SetupResult> {
  const blocked = await registerAttempt(database, 'setup', clientNetwork(address));
  if (blocked) return blocked;
  if (await hasUsers(database)) return { outcome: 'closed' };
  if (expectedCode === undefined) {
    console.error('SETUP_CODE não configurado: a primeira configuração está bloqueada');
    return { outcome: 'invalid_code' };
  }
  if (!timingSafeEqual(sha256(request.code), sha256(expectedCode))) {
    return { outcome: 'invalid_code' };
  }

  const user: User = {
    id: userIdSchema.parse(newId()),
    name: request.name,
    email: request.email,
  };
  const passwordHash = await hashPassword(request.password);
  const created = await insertFirstUser(database, {
    ...user,
    passwordHash,
    createdAt: Date.now(),
  });
  return created ? startSession(database, user) : { outcome: 'closed' };
}

export async function signIn(
  database: D1Database,
  request: SignInRequest,
  address: string,
): Promise<SignInResult> {
  // A rede vem primeiro: uma rede já bloqueada não consegue gastar as tentativas da conta.
  const blocked =
    (await registerAttempt(database, 'network', clientNetwork(address))) ??
    (await registerAttempt(database, 'account', request.email));
  if (blocked) return blocked;

  const found = await findUserByEmail(database, request.email);
  const matches = found
    ? await verifyPassword(request.password, found.passwordHash)
    : await verifyAgainstNobody(request.password);
  if (found === undefined || !matches) return { outcome: 'invalid_credentials' };

  await clearAttempts(database, `account:${request.email}`);
  return startSession(database, { id: found.id, name: found.name, email: found.email });
}

export async function signOut(database: D1Database, token: string): Promise<void> {
  await deleteSession(database, hashToken(token));
}
