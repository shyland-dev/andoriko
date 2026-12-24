import { PasskeyDevice } from '../../security/passkey-device';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const EMAIL = 'input[type="email"]';
const PASSWORD = 'input[autocomplete="current-password"]';

const open = () => openApp('/login', { status: 'signed_out' });

function apiError(code: string) {
  return { error: { code, message: 'x' } };
}

describe('SignIn', () => {
  it('não envia formulário incompleto e leva o foco ao primeiro erro', async () => {
    const { element, http, settle, submit } = await open();
    document.body.append(element);
    submit();
    await settle();
    http.expectNone({ method: 'POST', url: '/api/session' });
    expect(element.textContent).toContain('Informe um e-mail válido');
    expect(document.activeElement).toBe(element.querySelector(EMAIL));
    element.remove();
  });

  it('entra e abre o início com o menu', async () => {
    const { element, http, router, settle, submit, type } = await open();
    type(EMAIL, 'ana@example.com');
    type(PASSWORD, 'uma frase bem longa');
    submit();
    const request = http.expectOne({ method: 'POST', url: '/api/session' });
    expect(request.request.body).toEqual({
      email: 'ana@example.com',
      password: 'uma frase bem longa',
    });
    request.flush(SIGNED_IN);
    await settle();
    expect(router.url).toBe('/');
    expect(element.querySelector('.navigation')).not.toBeNull();
  });

  it('entra com passkey sem preencher nada', async () => {
    const credential = {
      id: 'abc',
      rawId: 'abc',
      type: 'public-key' as const,
      clientExtensionResults: {},
      response: { clientDataJSON: 'e30', authenticatorData: 'AA', signature: 'AA' },
    };
    vi.spyOn(PasskeyDevice.prototype, 'supported').mockReturnValue(true);
    vi.spyOn(PasskeyDevice.prototype, 'use').mockResolvedValue(credential);
    const { click, http, router, settle } = await open();
    click('Entrar com passkey');
    http.expectOne('/api/session/passkey/options').flush({ challenge: 'x' });
    const request = await vi.waitFor(() => http.expectOne('/api/session/passkey'));
    expect(request.request.body).toEqual({ credential });
    request.flush(SIGNED_IN);
    await settle();
    expect(router.url).toBe('/');
    vi.restoreAllMocks();
  });

  it.each([
    [401, 'invalid_credentials', {}, 'E-mail ou senha incorretos.'],
    [429, 'too_many_attempts', { 'Retry-After': '610' }, 'Tente de novo em 11 min.'],
    [500, 'internal_error', {}, 'Não foi possível concluir.'],
  ])('com %i, mostra o que houve', async (status, code, headers, text) => {
    const { element, http, settle, submit, type } = await open();
    type(EMAIL, 'ana@example.com');
    type(PASSWORD, 'errada');
    submit();
    http
      .expectOne({ method: 'POST', url: '/api/session' })
      .flush(apiError(code), { status, statusText: 'Erro', headers });
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(text);
  });

  it('mostra e oculta a senha', async () => {
    const { element, settle } = await open();
    const input = element.querySelector<HTMLInputElement>(PASSWORD);
    const toggle = element.querySelector<HTMLButtonElement>('app-password-field button');
    expect(input?.type).toBe('password');
    toggle?.click();
    await settle();
    expect(input?.type).toBe('text');
    expect(toggle?.getAttribute('aria-label')).toBe('Ocultar senha');
  });

  it('pede o código quando a conta usa duas etapas e reenvia tudo junto', async () => {
    const { element, http, router, settle, submit, type } = await open();
    type(EMAIL, 'ana@example.com');
    type(PASSWORD, 'uma frase bem longa');
    submit();
    http
      .expectOne({ method: 'POST', url: '/api/session' })
      .flush(apiError('second_factor_required'), { status: 401, statusText: 'Erro' });
    await settle();
    expect(element.querySelector('[role="alert"]')).toBeNull();

    type('input[autocomplete="one-time-code"]', '123 456');
    submit();
    const request = http.expectOne({ method: 'POST', url: '/api/session' });
    expect(request.request.body).toEqual({
      email: 'ana@example.com',
      password: 'uma frase bem longa',
      secondFactor: '123 456',
    });
    request.flush(SIGNED_IN);
    await settle();
    expect(router.url).toBe('/');
  });
});
