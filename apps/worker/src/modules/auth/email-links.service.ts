import { randomBytes } from 'node:crypto';

import {
  CONFIRMATION_LINK_HOURS,
  RESET_LINK_MINUTES,
  type PasswordReset,
  type PasswordResetRequest,
  type RecoveryEmailRequest,
  type UserId,
} from '@andoriko/contracts';

import type { Env } from '../../env';
import { sendSystemEmail } from '../outbound/send-system-email';
import { clearAttempts } from './auth.repository';
import { registerAttempt, registerNetworkAttempt, type TooManyAttempts } from './auth.service';
import {
  deleteEmailLink,
  findRecoveryTarget,
  hasUsableReset,
  insertEmailLink,
  isLocalAddress,
  resetPassword,
} from './email-links.repository';
import { EMAIL_TEXTS } from './email-link-texts';
import { hashPassword } from './password';
import { hashSecret } from './secrets';

const MINUTE = 60_000;

const createLinkToken = () => randomBytes(32).toString('hex');

/** O token vai depois do `#`, que o navegador não manda ao servidor. */
const linkTo = (appUrl: string, path: string, token: string) => `${appUrl}/${path}#${token}`;

export type RecoveryEmailResult =
  TooManyAttempts | { outcome: 'sent' } | { outcome: 'local_address' } | { outcome: 'not_sent' };

export async function requestRecoveryEmail(
  env: Env,
  appUrl: string,
  userId: UserId,
  { email, locale }: RecoveryEmailRequest,
): Promise<RecoveryEmailResult> {
  // Sem o limite, a instalação serviria para encher a caixa de outra pessoa.
  const blocked = await registerAttempt(env.DB, 'recovery-email', userId);
  if (blocked) return blocked;
  if (await isLocalAddress(env.DB, email)) return { outcome: 'local_address' };
  const token = createLinkToken();
  const tokenHash = hashSecret(token);
  const now = Date.now();
  const expiresAt = now + CONFIRMATION_LINK_HOURS * 60 * MINUTE;
  await insertEmailLink(env.DB, { tokenHash, userId, purpose: 'confirm', email, expiresAt }, now);
  const content = EMAIL_TEXTS[locale].confirm(linkTo(appUrl, 'confirm-recovery-email', token));
  if (await sendSystemEmail(env, { to: email, ...content })) return { outcome: 'sent' };
  await deleteEmailLink(env.DB, tokenHash);
  return { outcome: 'not_sent' };
}

/** O limite conta o e-mail digitado, exista ou não: assim ele também não revela nada. */
export async function limitPasswordReset(
  database: D1Database,
  email: string,
  address: string,
): Promise<TooManyAttempts | undefined> {
  return (
    (await registerNetworkAttempt(database, 'reset-network', address)) ??
    (await registerAttempt(database, 'reset', email))
  );
}

/** Roda depois da resposta, para o tempo dela não dizer se a conta existe. */
export async function sendPasswordReset(
  env: Env,
  appUrl: string,
  { email, locale }: PasswordResetRequest,
): Promise<void> {
  const target = await findRecoveryTarget(env.DB, email);
  if (target === undefined) return;
  const { userId, recoveryEmail } = target;
  const token = createLinkToken();
  const now = Date.now();
  const link = {
    tokenHash: hashSecret(token),
    userId,
    purpose: 'reset' as const,
    email: recoveryEmail,
    expiresAt: now + RESET_LINK_MINUTES * MINUTE,
  };
  await insertEmailLink(env.DB, link, now);
  const content = EMAIL_TEXTS[locale].reset(linkTo(appUrl, 'reset-password', token));
  if (!(await sendSystemEmail(env, { to: recoveryEmail, ...content }))) {
    console.error('O link para trocar a senha não saiu: nenhum domínio conseguiu enviar');
  }
}

export async function completePasswordReset(
  database: D1Database,
  { token, password }: PasswordReset,
  address: string,
): Promise<TooManyAttempts | { outcome: 'changed' } | { outcome: 'invalid_link' }> {
  const blocked = await registerNetworkAttempt(database, 'link', address);
  if (blocked) return blocked;
  const tokenHash = hashSecret(token);
  // O hash da senha é caro: só para quem tem um link que vale.
  if (!(await hasUsableReset(database, tokenHash, Date.now()))) return { outcome: 'invalid_link' };
  const passwordHash = await hashPassword(password);
  const email = await resetPassword(database, tokenHash, passwordHash, Date.now());
  if (email === undefined) return { outcome: 'invalid_link' };
  await clearAttempts(database, [`account:${email}`]);
  return { outcome: 'changed' };
}
