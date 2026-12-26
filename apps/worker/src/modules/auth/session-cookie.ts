import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { CookieOptions } from 'hono/utils/cookie';

/** O navegador só aceita `__Host-` com `Secure`, `Path=/` e sem domínio. */
const NAME = '__Host-andoriko_session';
const OPTIONS = {
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'Strict',
} as const satisfies CookieOptions;

export function readSessionCookie(context: Context): string | undefined {
  return getCookie(context, NAME);
}

export function writeSessionCookie(context: Context, token: string, lifetimeMs: number): void {
  setCookie(context, NAME, token, { ...OPTIONS, maxAge: lifetimeMs / 1000 });
}

export function clearSessionCookie(context: Context): void {
  deleteCookie(context, NAME, OPTIONS);
}
