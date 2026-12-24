import { openApp, SIGNED_IN, USER } from '../../../testing/open-app';

describe('Recover', () => {
  it('troca a senha, mostra a chave nova e abre o início', async () => {
    const app = await openApp('/recover', { status: 'signed_out' });
    const { click, element, http, router, settle, submit, type } = app;
    type('input[type="email"]', 'ana@example.com');
    type('input[autocomplete="off"]', 'abcd-efgh-'.repeat(4));
    type('input[autocomplete="new-password"]', 'outra frase bem longa');
    submit();
    http.expectOne('/api/recovery').flush({ user: USER, recoveryKey: 'WXYZ2345'.repeat(4) });
    app.session = SIGNED_IN;
    await settle();
    expect(element.textContent).toContain('WXYZ-2345');

    click('Já guardei');
    await settle();
    expect(router.url).toBe('/');
  });
});
