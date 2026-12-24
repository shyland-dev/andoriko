import { passkeyRegistrationSchema, passkeySignInSchema, type User } from '@andoriko/contracts';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type * as z from 'zod';

import { fromBase64Url, toBase64Url } from '../../crypto/encoding';
import {
  registerNetworkAttempt,
  startSession,
  type SignedIn,
  type TooManyAttempts,
} from './auth.service';
import {
  findPasskey,
  insertChallenge,
  insertPasskey,
  listPasskeys,
  markPasskeyUsed,
  takeChallenge,
} from './passkey.repository';

const CHALLENGE_LIFETIME = 5 * 60_000;

/** De onde a passkey vale: o domínio do endereço configurado, nunca o do cabeçalho `Host`. */
export interface RelyingParty {
  database: D1Database;
  appUrl: string;
}

const domainOf = (appUrl: string) => new URL(appUrl).hostname;

async function saveChallenge(database: D1Database, challenge: string, userId: User['id'] | null) {
  const now = Date.now();
  await insertChallenge(database, { challenge, userId, expiresAt: now + CHALLENGE_LIFETIME }, now);
}

export async function beginPasskeyRegistration({ database, appUrl }: RelyingParty, user: User) {
  const existing = await listPasskeys(database, user.id);
  const options = await generateRegistrationOptions({
    rpName: 'Andoriko',
    rpID: domainOf(appUrl),
    userID: new TextEncoder().encode(user.id),
    userName: user.email,
    userDisplayName: user.name,
    attestationType: 'none',
    excludeCredentials: existing.map(({ id }) => ({ id })),
    // Com a verificação do dispositivo (biometria ou PIN), a passkey já vale por dois fatores.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  await saveChallenge(database, options.challenge, user.id);
  return options;
}

/** O verificador lança erro para qualquer resposta inválida. O motivo fica só no log. */
async function verifyOrReject<T>(verify: () => Promise<T>): Promise<T | undefined> {
  try {
    return await verify();
  } catch (error) {
    console.warn('Passkey recusada:', error instanceof Error ? error.message : 'erro desconhecido');
    return undefined;
  }
}

export async function registerPasskey(
  { database, appUrl }: RelyingParty,
  user: User,
  { name, credential }: z.output<typeof passkeyRegistrationSchema>,
): Promise<'registered' | 'invalid' | 'duplicate'> {
  const result = await verifyOrReject(() =>
    verifyRegistrationResponse({
      response: { ...credential, clientExtensionResults: {} },
      expectedChallenge: (challenge) => takeChallenge(database, challenge, user.id, Date.now()),
      expectedOrigin: appUrl,
      expectedRPID: domainOf(appUrl),
      requireUserVerification: true,
    }),
  );
  if (!result?.verified) return 'invalid';

  const { id, publicKey, counter } = result.registrationInfo.credential;
  const created = await insertPasskey(database, {
    id,
    userId: user.id,
    name,
    publicKey: toBase64Url(publicKey),
    counter,
    createdAt: Date.now(),
  });
  return created ? 'registered' : 'duplicate';
}

export async function beginPasskeySignIn(
  { database, appUrl }: RelyingParty,
  address: string,
): Promise<
  | TooManyAttempts
  | { outcome: 'ready'; options: Awaited<ReturnType<typeof generateAuthenticationOptions>> }
> {
  const blocked = await registerNetworkAttempt(database, 'passkey', address);
  if (blocked) return blocked;
  // Sem lista de passkeys: o dispositivo mostra as que tem, e a API não revela quais contas existem.
  const options = await generateAuthenticationOptions({
    rpID: domainOf(appUrl),
    userVerification: 'required',
  });
  await saveChallenge(database, options.challenge, null);
  return { outcome: 'ready', options };
}

export async function signInWithPasskey(
  { database, appUrl }: RelyingParty,
  { credential }: z.output<typeof passkeySignInSchema>,
): Promise<SignedIn | { outcome: 'invalid_passkey' }> {
  const stored = await findPasskey(database, credential.id);
  if (stored === undefined) return { outcome: 'invalid_passkey' };
  const result = await verifyOrReject(() =>
    verifyAuthenticationResponse({
      response: { ...credential, clientExtensionResults: {} },
      expectedChallenge: (challenge) => takeChallenge(database, challenge, null, Date.now()),
      expectedOrigin: appUrl,
      expectedRPID: domainOf(appUrl),
      credential: {
        id: credential.id,
        publicKey: fromBase64Url(stored.publicKey),
        counter: stored.counter,
      },
      requireUserVerification: true,
    }),
  );
  if (!result?.verified) return { outcome: 'invalid_passkey' };

  const { newCounter } = result.authenticationInfo;
  await markPasskeyUsed(database, credential.id, newCounter, Date.now());
  return startSession(database, stored.user);
}
