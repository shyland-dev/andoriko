import { apiErrorSchema, sessionStateSchema } from '@andoriko/contracts';
import { applyD1Migrations } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';

export const ORIGIN = 'https://mail.example.com';
export const OWNER = { name: 'Ana', email: 'ana@example.com', password: 'uma frase bem longa' };
export const SETUP = { ...OWNER, code: 'teste codigo de uso unico' };

export interface CallOptions {
  body?: unknown;
  cookie?: string | undefined;
  ip?: string;
  origin?: string | null;
  userAgent?: string;
}

export function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const { body, cookie, ip = '192.0.2.1', origin = ORIGIN } = options;
  const headers = new Headers({ 'CF-Connecting-IP': ip });
  if (options.userAgent !== undefined) headers.set('User-Agent', options.userAgent);
  if (origin !== null) headers.set('Origin', origin);
  if (cookie !== undefined) headers.set('Cookie', cookie);
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
  });
}

export const signIn = (password: string, options: CallOptions & { email?: string } = {}) =>
  call('POST', '/api/session', {
    ...options,
    body: { email: options.email ?? OWNER.email, password },
  });

export function cookieOf(response: Response): string {
  return response.headers.get('Set-Cookie')?.split(';')[0] ?? '';
}

export async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).error.code;
}

export async function sessionStatus(cookie?: string): Promise<string> {
  const response = await call('GET', '/api/session', { cookie });
  return sessionStateSchema.parse(await response.json()).status;
}

/** Deixa a conta já com o número de tentativas pedido, sem gastar tempo com o hash. */
export async function setAttempts(key: string, count: number, resetsAt = Date.now() + 15 * 60_000) {
  await env.DB.prepare('INSERT INTO access_attempts (key, count, resets_at) VALUES (?, ?, ?)')
    .bind(key, count, resetsAt)
    .run();
}

export async function resetDatabase(): Promise<void> {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.batch(
    [
      'messages',
      'inbound_deliveries',
      'addresses',
      'mailbox_members',
      'spam_lessons',
      'filters',
      'blocked_senders',
      'suppressed_addresses',
      'mailboxes',
      'sessions',
      'passkeys',
      'passkey_challenges',
      'recovery_codes',
      'totp_secrets',
      'invites',
      'email_links',
      'users',
      'access_attempts',
      'send_providers',
      'audit_log',
      'backups',
      'backup_files',
      'removed_files',
    ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
  );
}
