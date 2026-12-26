import { openApp, SIGNED_IN, USER } from '../../../testing/open-app';

const TOKEN = 'b'.repeat(43);
const refuse = (code: string, status: number) =>
  [{ error: { code, message: 'x' } }, { status, statusText: 'Erro' }] as const;

async function openInvite() {
  location.hash = TOKEN;
  return openApp('/invite', { status: 'signed_out' });
}

async function openForm() {
  const app = await openInvite();
  const request = app.http.expectOne('/api/invitation');
  expect(request.request.body).toEqual({ token: TOKEN });
  request.flush({ name: 'Caio' });
  await app.settle();
  app.type('input[type="email"]', 'caio@example.com');
  app.type('input[autocomplete="new-password"]', 'uma frase bem longa');
  app.submit();
  return { app, accept: app.http.expectOne('/api/invitation/accept') };
}

describe('InvitePage', () => {
  afterEach(() => {
    location.hash = '';
  });

  it('cria a conta com o nome do convite e mostra a chave antes de seguir', async () => {
    const { app, accept } = await openForm();
    expect(accept.request.body).toEqual({
      token: TOKEN,
      name: 'Caio',
      email: 'caio@example.com',
      password: 'uma frase bem longa',
    });
    accept.flush({ user: USER, recoveryKey: 'ABCDEFGH'.repeat(4) });
    app.session = SIGNED_IN;
    await app.settle();
    expect(app.element.textContent).toContain('ABCD-EFGH-ABCD');
    app.click('Já guardei');
    await app.settle();
    expect(app.router.url).toBe('/');
  });

  it('e-mail repetido deixa corrigir; convite gasto no meio do caminho, não', async () => {
    const { app, accept } = await openForm();
    accept.flush(...refuse('email_taken', 409));
    await app.settle();
    expect(app.element.textContent).toContain('já é usado por outra conta');
    app.submit();
    app.http.expectOne('/api/invitation/accept').flush(...refuse('invalid_invite', 404));
    await app.settle();
    expect(app.element.textContent).toContain('Convite vencido');
    expect(app.element.querySelector('form')).toBeNull();
  });

  it('não troca a conta de quem já entrou', async () => {
    location.hash = TOKEN;
    const app = await openApp('/invite', SIGNED_IN);
    app.http.expectNone('/api/invitation');
    expect(app.element.querySelector('app-invite')?.textContent).toContain('Saia');
  });

  it('sem conexão, deixa tentar de novo', async () => {
    const app = await openInvite();
    app.http.expectOne('/api/invitation').error(new ProgressEvent('error'));
    await app.settle();
    app.click('Tentar novamente');
    await app.settle();
    app.http.expectOne('/api/invitation');
  });
});
