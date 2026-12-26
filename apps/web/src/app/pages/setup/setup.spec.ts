import { openApp, SIGNED_IN, USER, type OpenedApp } from '../../../testing/open-app';

const REQUEST = {
  code: 'ABCDE-FGHJK-MNPQR-STUVW',
  name: 'Ana',
  email: 'ana@example.com',
  password: 'uma frase bem longa',
};

async function openFilled(): Promise<OpenedApp> {
  const app = await openApp('/setup', { status: 'setup' });
  app.type('input[autocomplete="off"]', REQUEST.code);
  app.type('input[autocomplete="name"]', REQUEST.name);
  app.type('input[type="email"]', REQUEST.email);
  app.type('input[autocomplete="new-password"]', REQUEST.password);
  return app;
}

describe('Setup', () => {
  it('cria a conta e só segue depois de mostrar a chave de recuperação', async () => {
    const app = await openFilled();
    const { click, element, http, router, settle, submit } = app;
    submit();
    const request = http.expectOne({ method: 'POST', url: '/api/setup' });
    expect(request.request.body).toEqual(REQUEST);
    request.flush({ user: USER, recoveryKey: 'ABCDEFGH'.repeat(4) });
    app.session = SIGNED_IN;
    await settle();
    expect(router.url).toBe('/setup');
    expect(element.textContent).toContain('ABCD-EFGH-ABCD');
    expect(element.querySelector('.navigation')).toBeNull();

    click('Já guardei');
    await settle();
    expect(router.url).toBe('/');
  });

  it('recusa senha curta antes de enviar', async () => {
    const { element, http, settle, submit, type } = await openFilled();
    type('input[autocomplete="new-password"]', 'curta');
    submit();
    await settle();
    http.expectNone('/api/setup');
    expect(element.textContent).toContain('Use entre 12 e 128 caracteres');
  });

  it('vai para a entrada se outra pessoa já configurou', async () => {
    const app = await openFilled();
    const { http, router, settle, submit } = app;
    submit();
    app.session = { status: 'signed_out' };
    http
      .expectOne('/api/setup')
      .flush(
        { error: { code: 'setup_closed', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(router.url).toBe('/login');
  });
});
