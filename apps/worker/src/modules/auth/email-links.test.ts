import { securityStateSchema } from '@andoriko/contracts';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  ORIGIN,
  OWNER,
  resetDatabase,
  sessionStatus,
  setAttempts,
  SETUP,
  signIn,
} from '../../../test/api';
import { createApp } from '../../app';

const OUTSIDE = 'ana@example.org';
const NEW_PASSWORD = 'outra frase bem longa';
const email = vi.fn<(message: { to: string[]; from: unknown; text: string }) => Promise<unknown>>();
const run = (sql: string) => env.DB.prepare(sql).run();

let owner: string;

/** Como `call`, com o envio observado e esperando o que roda depois da resposta. */
async function send(method: string, path: string, body?: unknown, cookie = '') {
  const context = createExecutionContext();
  const response = await createApp().request(
    `${ORIGIN}${path}`,
    {
      method,
      headers: {
        Origin: ORIGIN,
        Host: 'mal.example.org',
        Cookie: cookie,
        'CF-Connecting-IP': '192.0.2.1',
      },
      body: body === undefined ? null : JSON.stringify(body),
    },
    { ...env, EMAIL: { send: email } as unknown as SendEmail },
    context,
  );
  await waitOnExecutionContext(context);
  return response;
}
const lastToken = () => /#([0-9a-f]{64})\s/.exec(email.mock.lastCall?.[0].text ?? '')?.[1] ?? '';
const ask = (address = OUTSIDE) =>
  send('PUT', '/api/account/recovery-email', { email: address, locale: 'pt-BR' }, owner);
const confirm = (token: string) => send('POST', '/api/recovery-email/confirm', { token });
const forgot = (address = OWNER.email) =>
  send('POST', '/api/password-reset', { email: address, locale: 'en' });
const complete = (token: string, password = NEW_PASSWORD) =>
  send('POST', '/api/password-reset/complete', { token, password });
async function security() {
  const response = await call('GET', '/api/account/security', { cookie: owner });
  return securityStateSchema.parse(await response.json());
}
async function setRecoveryEmail() {
  await ask();
  expect((await confirm(lastToken())).status).toBe(204);
  email.mockClear();
}

beforeEach(async () => {
  await resetDatabase();
  email.mockReset().mockResolvedValue({ messageId: '<a@example.com>' });
  vi.restoreAllMocks();
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Contato', 1)");
  await run("INSERT INTO addresses VALUES ('contato@example.com', 'm1')");
});

describe('e-mail de recuperação', () => {
  it('só vale depois de confirmado, e o link serve uma vez', async () => {
    expect((await ask()).status).toBe(204);
    expect(email.mock.lastCall?.[0]).toMatchObject({
      to: [OUTSIDE],
      from: { email: 'no-reply@example.com' },
    });
    expect(email.mock.lastCall?.[0].text).toContain(`${ORIGIN}/confirm-recovery-email#`);
    expect(await security()).toMatchObject({
      recoveryEmail: null,
      pendingRecoveryEmail: OUTSIDE,
    });
    await forgot();
    expect(email).toHaveBeenCalledTimes(1);

    const token = lastToken();
    expect((await confirm(token)).status).toBe(204);
    expect(await security()).toMatchObject({ recoveryEmail: OUTSIDE, pendingRecoveryEmail: null });
    expect(await errorCode(await confirm(token))).toBe('invalid_link');
  });

  it('o pedido novo anula o anterior, e o vencido não vale', async () => {
    await ask('errado@example.org');
    const first = lastToken();
    await ask();
    expect((await confirm(first)).status).toBe(404);
    await run('UPDATE email_links SET expires_at = 1');
    expect((await confirm(lastToken())).status).toBe(404);
    expect((await security()).pendingRecoveryEmail).toBeNull();
  });

  it('recusa um endereço da instalação e avisa quando o envio falha', async () => {
    expect(await errorCode(await ask('contato@example.com'))).toBe('local_address');
    vi.spyOn(console, 'warn').mockReturnValue();
    email.mockRejectedValue(Object.assign(new Error('x'), { code: 'E_SENDER_NOT_VERIFIED' }));
    const failed = await ask();
    expect([failed.status, await errorCode(failed)]).toEqual([502, 'email_not_sent']);
    expect((await security()).pendingRecoveryEmail).toBeNull();
  });

  it('exige sessão e identidade confirmada, e tem limite', async () => {
    const path = '/api/account/recovery-email';
    expect((await call('DELETE', path)).status).toBe(401);
    await run('UPDATE sessions SET verified_at = 0');
    expect(await errorCode(await ask())).toBe('confirmation_required');
    expect((await call('DELETE', path, { cookie: owner })).status).toBe(403);
    await run(`UPDATE sessions SET verified_at = ${Date.now().toString()}`);
    const id = await env.DB.prepare('SELECT id FROM users').first<string>('id');
    await setAttempts(`recovery-email:${id ?? ''}`, 5);
    expect((await ask()).status).toBe(429);
    expect(email).not.toHaveBeenCalled();
  });

  it('remover também anula o link de senha que já saiu', async () => {
    await setRecoveryEmail();
    await forgot();
    await call('DELETE', '/api/account/recovery-email', { cookie: owner });
    expect((await security()).recoveryEmail).toBeNull();
    expect((await complete(lastToken())).status).toBe(404);
  });
});

describe('trocar a senha por e-mail', () => {
  beforeEach(setRecoveryEmail);

  it('troca uma vez, encerra as sessões e não entra sozinho', async () => {
    await forgot();
    const sent = email.mock.lastCall?.[0];
    expect(sent?.to).toEqual([OUTSIDE]);
    // Nunca o endereço de quem pediu: o `Host` é escolhido por ele.
    expect(sent?.text).toContain(`${ORIGIN}/reset-password#`);
    expect(sent?.text).not.toContain(OWNER.email);
    const token = lastToken();
    const done = await complete(token);
    expect([done.status, done.headers.get('Set-Cookie')]).toEqual([204, null]);
    expect(await sessionStatus(owner)).toBe('signed_out');
    expect((await signIn(OWNER.password)).status).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
    expect(await errorCode(await complete(token, 'mais uma frase longa'))).toBe('invalid_link');
  });

  it('dois pedidos ao mesmo tempo com o mesmo link trocam uma vez só', async () => {
    await forgot();
    const token = lastToken();
    const results = await Promise.all([complete(token), complete(token, 'mais uma frase longa')]);
    expect(results.map(({ status }) => status).sort()).toEqual([204, 404]);
  });

  it('responde igual para conta que não existe, sem mandar nada', async () => {
    const known = await forgot();
    email.mockClear();
    const unknown = await forgot('ninguem@example.com');
    expect([unknown.status, await unknown.text()]).toEqual([known.status, await known.text()]);
    expect(email).not.toHaveBeenCalled();
    await setAttempts('reset:outra@example.com', 3);
    expect((await forgot('outra@example.com')).status).toBe(429);
  });

  it('mantém a verificação em duas etapas', async () => {
    const id = await env.DB.prepare('SELECT id FROM users').first<string>('id');
    await run(`INSERT INTO totp_secrets (user_id, sealed_secret, confirmed_at)
      VALUES ('${id ?? ''}', 'x', 1)`);
    await forgot();
    expect((await complete(lastToken())).status).toBe(204);
    expect(await errorCode(await signIn(NEW_PASSWORD))).toBe('second_factor_required');
  });

  it('conta desativada não recebe link nem usa o que já tinha', async () => {
    await forgot();
    const token = lastToken();
    email.mockClear();
    await run('UPDATE users SET disabled_at = 1');
    expect((await complete(token)).status).toBe(404);
    await forgot();
    expect(email).not.toHaveBeenCalled();
  });

  it('o link vencido ou de outro tipo não troca a senha', async () => {
    await ask('novo@example.org');
    expect((await complete(lastToken())).status).toBe(404);
    await forgot();
    await run('UPDATE email_links SET expires_at = 1');
    expect((await complete(lastToken())).status).toBe(404);
    expect((await signIn(OWNER.password)).status).toBe(200);
  });

  it('trocar a senha por dentro anula o link que saiu antes', async () => {
    await forgot();
    await call('PUT', '/api/account/password', { cookie: owner, body: { password: NEW_PASSWORD } });
    expect((await complete(lastToken())).status).toBe(404);
  });
});
