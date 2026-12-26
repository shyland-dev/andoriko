import { openApp } from '../../../testing/open-app';

const TOKEN = 'a1'.repeat(32);
const SIGNED_OUT = { status: 'signed_out' } as const;
const refuse = (code: string, status: number) =>
  [{ error: { code, message: 'x' } }, { status, statusText: 'Erro' }] as const;
const DONE = [null, { status: 204, statusText: 'No Content' }] as const;

describe('links por e-mail', () => {
  afterEach(() => {
    location.hash = '';
  });

  it('pede o link e responde sem dizer se a conta existe', async () => {
    const app = await openApp('/forgot-password', SIGNED_OUT);
    app.type('input[type="email"]', 'ana@example.com');
    app.submit();
    const request = app.http.expectOne('/api/password-reset');
    expect(request.request.body).toEqual({ email: 'ana@example.com', locale: 'pt-BR' });
    request.flush(...DONE);
    await app.settle();
    expect(app.element.textContent).toContain('Se a conta tiver um e-mail de recuperação');
  });

  it('troca a senha com o token do link', async () => {
    location.hash = TOKEN;
    const app = await openApp('/reset-password', SIGNED_OUT);
    app.type('input[autocomplete="new-password"]', 'uma frase bem longa');
    app.submit();
    const request = app.http.expectOne('/api/password-reset/complete');
    expect(request.request.body).toEqual({ token: TOKEN, password: 'uma frase bem longa' });
    request.flush(...DONE);
    await app.settle();
    expect(app.element.textContent).toContain('Senha trocada');
  });

  it('link gasto ou incompleto leva a pedir outro', async () => {
    location.hash = TOKEN;
    const app = await openApp('/reset-password', SIGNED_OUT);
    app.type('input[autocomplete="new-password"]', 'uma frase bem longa');
    app.submit();
    app.http.expectOne('/api/password-reset/complete').flush(...refuse('invalid_link', 404));
    await app.settle();
    expect(app.element.querySelector('form')).toBeNull();
    expect(app.element.querySelector('a[href="/forgot-password"]')).not.toBeNull();
  });

  it('confirma o e-mail só depois do clique', async () => {
    location.hash = TOKEN;
    const app = await openApp('/confirm-recovery-email', SIGNED_OUT);
    app.http.expectNone('/api/recovery-email/confirm');
    app.click('Confirmar');
    app.http.expectOne('/api/recovery-email/confirm').flush(...DONE);
    await app.settle();
    expect(app.element.textContent).toContain('E-mail confirmado');
  });

  it('sem token, o link é inválido', async () => {
    const app = await openApp('/confirm-recovery-email', SIGNED_OUT);
    expect(app.element.textContent).toContain('Link vencido ou já usado');
  });
});
