import {
  userIdSchema,
  type RecoveryRequest,
  type SessionState,
  type SetupRequest,
  type SignInRequest,
  type User,
} from '@andoriko/contracts';
import { clientNetwork, describeDevice } from '@andoriko/core';

import { newId } from '../../ids';
import { findRestore } from '../backup/restore.repository';
import {
  clearAttempts,
  countAttempt,
  deleteSession,
  findSession,
  findUserByEmail,
  hasUsers,
  insertFirstUser,
  insertSession,
  resetAccess,
  touchSession,
  type StoredSession,
} from './auth.repository';
import { hashPassword, verifyAgainstNobody, verifyPassword } from './password';
import { checkSecondFactor, type SecretStore } from './second-factor.service';
import { createRecoveryKey, createSessionToken, hashSecret } from './secrets';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const SESSION_LIFETIME = 30 * DAY;
/** O último uso é gravado no máximo uma vez neste intervalo, para não escrever a cada pedido. */
export const LAST_SEEN_INTERVAL = 60 * MINUTE;

/** O segundo fator tem prazo maior: são só 6 dígitos, e quem chega nele já sabe a senha. */
export const ATTEMPT_POLICIES = {
  account: { limit: 10, window: 15 * MINUTE },
  network: { limit: 30, window: 15 * MINUTE },
  setup: { limit: 10, window: 15 * MINUTE },
  /** Pedidos de desafio: a passkey em si não dá para adivinhar. */
  passkey: { limit: 60, window: 15 * MINUTE },
  /** O token do convite não dá para adivinhar: o limite só poupa o banco. */
  invite: { limit: 30, window: 15 * MINUTE },
  recovery: { limit: 10, window: 15 * MINUTE },
  /** Cada um manda um e-mail, então o limite é mais curto. */
  'recovery-email': { limit: 5, window: 60 * MINUTE },
  reset: { limit: 3, window: 60 * MINUTE },
  'reset-network': { limit: 10, window: 60 * MINUTE },
  /** Abrir um link que foi por e-mail. O token não dá para adivinhar. */
  link: { limit: 30, window: 15 * MINUTE },
  'second-factor': { limit: 20, window: DAY },
} as const;

type AttemptScope = keyof typeof ATTEMPT_POLICIES;

/** De onde veio o pedido. */
export interface Client {
  address: string;
  userAgent: string;
}

export interface TooManyAttempts {
  outcome: 'too_many_attempts';
  retryAfterSeconds: number;
}

export interface SignedIn {
  outcome: 'signed_in';
  user: User;
  token: string;
}

/** Conta criada ou recuperada: a chave de recuperação nova precisa ser mostrada. */
export interface AccountOpened extends SignedIn {
  recoveryKey: string;
}

export type SetupResult =
  AccountOpened | TooManyAttempts | { outcome: 'invalid_code' } | { outcome: 'closed' };

/** Só é dito a quem provou ser da conta. */
export interface AccountDisabled {
  outcome: 'account_disabled';
}

export type IdentityFailure =
  | TooManyAttempts
  | AccountDisabled
  | { outcome: 'invalid_credentials' }
  | { outcome: 'second_factor_required' }
  | { outcome: 'invalid_second_factor' };

export type SignInResult = SignedIn | IdentityFailure;

export type RecoveryResult =
  AccountOpened | AccountDisabled | TooManyAttempts | { outcome: 'invalid_recovery_key' };

/** Conta a tentativa antes de conferir, para pedidos simultâneos não passarem do limite. */
export async function registerAttempt(
  database: D1Database,
  scope: AttemptScope,
  subject: string,
): Promise<TooManyAttempts | undefined> {
  const { limit, window } = ATTEMPT_POLICIES[scope];
  const now = Date.now();
  const { count, resetsAt } = await countAttempt(
    database,
    `${scope}:${subject}`,
    now,
    now + window,
  );
  if (count <= limit) return undefined;
  return { outcome: 'too_many_attempts', retryAfterSeconds: Math.ceil((resetsAt - now) / 1000) };
}

/** Limite só por rede. */
export function registerNetworkAttempt(
  database: D1Database,
  scope: AttemptScope,
  address: string,
): Promise<TooManyAttempts | undefined> {
  return registerAttempt(database, scope, clientNetwork(address));
}

export async function startSession(
  database: D1Database,
  user: User,
  client: Client,
): Promise<SignedIn> {
  const token = createSessionToken();
  const now = Date.now();
  await insertSession(database, {
    id: newId(),
    userId: user.id,
    tokenHash: hashSecret(token),
    createdAt: now,
    expiresAt: now + SESSION_LIFETIME,
    verifiedAt: now,
    lastSeenAt: now,
    ...describeDevice(client.userAgent),
  });
  return { outcome: 'signed_in', user, token };
}

export async function findActiveSession(
  database: D1Database,
  token: string | undefined,
): Promise<StoredSession | undefined> {
  if (token === undefined) return undefined;
  const now = Date.now();
  const session = await findSession(database, hashSecret(token), now);
  if (session !== undefined && now - session.lastSeenAt > LAST_SEEN_INTERVAL) {
    await touchSession(database, session.id, now);
  }
  return session;
}

export async function getSessionState(
  database: D1Database,
  token: string | undefined,
): Promise<SessionState> {
  const session = await findActiveSession(database, token);
  if (session !== undefined) return { status: 'signed_in', user: session.user };
  return { status: (await hasUsers(database)) ? 'signed_out' : 'setup' };
}

export async function setUpOwner(
  database: D1Database,
  request: SetupRequest,
  expectedCode: string | undefined,
  client: Client,
): Promise<SetupResult> {
  const blocked = await registerNetworkAttempt(database, 'setup', client.address);
  if (blocked) return blocked;
  if ((await hasUsers(database)) || (await findRestore(database))) return { outcome: 'closed' };
  if (expectedCode === undefined) {
    console.error('SETUP_CODE não configurado: a primeira configuração está bloqueada');
    return { outcome: 'invalid_code' };
  }
  // Comparar os hashes não revela, pelo tempo, quantos caracteres estavam certos.
  if (hashSecret(request.code) !== hashSecret(expectedCode)) return { outcome: 'invalid_code' };

  const user: User = {
    id: userIdSchema.parse(newId()),
    name: request.name,
    email: request.email,
    role: 'owner',
    picture: null,
  };
  const recoveryKey = createRecoveryKey();
  const created = await insertFirstUser(database, {
    ...user,
    passwordHash: await hashPassword(request.password),
    recoveryKeyHash: hashSecret(recoveryKey),
    createdAt: Date.now(),
  });
  if (!created) return { outcome: 'closed' };
  return { ...(await startSession(database, user, client)), recoveryKey };
}

/** Confere senha e segundo fator, com limite de tentativas. */
export async function verifyIdentity(
  store: SecretStore,
  request: SignInRequest,
  address: string,
): Promise<IdentityFailure | { outcome: 'verified'; user: User }> {
  const { database } = store;
  // A rede vem primeiro: uma rede já bloqueada não consegue gastar as tentativas da conta.
  const blocked =
    (await registerNetworkAttempt(database, 'network', address)) ??
    (await registerAttempt(database, 'account', request.email));
  if (blocked) return blocked;

  const found = await findUserByEmail(database, request.email);
  const matches = found
    ? await verifyPassword(request.password, found.passwordHash)
    : await verifyAgainstNobody(request.password);
  if (found === undefined || !matches) return { outcome: 'invalid_credentials' };

  const { user } = found;
  if (request.secondFactor !== undefined) {
    const exhausted = await registerAttempt(database, 'second-factor', user.id);
    if (exhausted) return exhausted;
  }
  const check = await checkSecondFactor(store, user.id, request.secondFactor);
  if (check === 'missing') return { outcome: 'second_factor_required' };
  if (check === 'invalid') return { outcome: 'invalid_second_factor' };

  await clearAttempts(database, [`account:${request.email}`, `second-factor:${user.id}`]);
  if (found.isDisabled) return { outcome: 'account_disabled' };
  return { outcome: 'verified', user };
}

export async function signIn(
  store: SecretStore,
  request: SignInRequest,
  client: Client,
): Promise<SignInResult> {
  const result = await verifyIdentity(store, request, client.address);
  if (result.outcome !== 'verified') return result;
  return startSession(store.database, result.user, client);
}

/** Entra só com a chave de recuperação. A chave usada deixa de valer e uma nova é criada. */
export async function recoverAccount(
  database: D1Database,
  request: RecoveryRequest,
  client: Client,
): Promise<RecoveryResult> {
  const blocked =
    (await registerNetworkAttempt(database, 'network', client.address)) ??
    (await registerAttempt(database, 'recovery', request.email));
  if (blocked) return blocked;

  const found = await findUserByEmail(database, request.email);
  const usedKeyHash = hashSecret(request.recoveryKey);
  if (found?.recoveryKeyHash !== usedKeyHash) return { outcome: 'invalid_recovery_key' };
  if (found.isDisabled) return { outcome: 'account_disabled' };

  const recoveryKey = createRecoveryKey();
  const reset = await resetAccess(database, found.user.id, usedKeyHash, {
    passwordHash: await hashPassword(request.password),
    recoveryKeyHash: hashSecret(recoveryKey),
  });
  if (!reset) return { outcome: 'invalid_recovery_key' };
  await clearAttempts(database, [
    `account:${request.email}`,
    `recovery:${request.email}`,
    `second-factor:${found.user.id}`,
  ]);
  return { ...(await startSession(database, found.user, client)), recoveryKey };
}

export async function signOut(database: D1Database, token: string): Promise<void> {
  await deleteSession(database, hashSecret(token));
}
