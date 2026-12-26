import { TestBed } from '@angular/core/testing';
import type { Passkey, SecurityState } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { Identity } from '../../account/identity';
import { PasskeyDevice } from '../../security/passkey-device';
import { openApp, SIGNED_IN, type OpenedApp } from '../../../testing/open-app';

const OFF: SecurityState = {
  totpEnabled: false,
  recoveryCodesLeft: 0,
  hasRecoveryKey: true,
  recoveryEmail: null,
  pendingRecoveryEmail: null,
};
const ON: SecurityState = {
  totpEnabled: true,
  recoveryCodesLeft: 10,
  hasRecoveryKey: true,
  recoveryEmail: null,
  pendingRecoveryEmail: null,
};

const CONFIRMATION_REQUIRED = [
  { error: { code: 'confirmation_required', message: 'x' } },
  { status: 403, statusText: 'Forbidden' },
] as const;
const NOTEBOOK: Passkey = { id: 'abc', name: 'Notebook', createdAt: 0, lastUsedAt: null };

async function answerPasskeys({ http, settle }: OpenedApp, passkeys: Passkey[]): Promise<void> {
  await vi.waitFor(() => {
    http.expectOne({ method: 'GET', url: '/api/account/passkeys' }).flush({ passkeys });
  });
  await settle();
}

/** Responde à leitura do estado, que só acontece depois de a página abrir. */
async function answerState(
  app: OpenedApp,
  state: SecurityState,
  passkeys: Passkey[] = [],
): Promise<void> {
  await vi.waitFor(() => {
    app.http.expectOne('/api/account/security').flush(state);
  });
  await answerPasskeys(app, passkeys);
}

async function open(state: SecurityState, passkeys?: Passkey[]): Promise<OpenedApp> {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/security');
  await answerState(app, state, passkeys);
  return app;
}

describe('Security', () => {
  beforeEach(() => {
    vi.spyOn(PasskeyDevice.prototype, 'supported').mockReturnValue(true);
  });

  afterEach(() => {
    document.querySelectorAll('dialog').forEach((dialog) => {
      dialog.remove();
    });
    vi.restoreAllMocks();
  });

  it('ativa com o QR code, confirma e mostra os códigos', async () => {
    const app = await open(OFF);
    const { click, element, http, settle, submit, type } = app;
    click('Ativar');
    http
      .expectOne({ method: 'POST', url: '/api/account/totp' })
      .flush({ secret: 'SEGREDO', uri: 'otpauth://totp/Andoriko:ana?secret=SEGREDO' });
    await settle();
    expect(element.querySelector('app-qr-code path')?.getAttribute('d')).toContain('M4 4h1v1h-1z');
    expect(element.textContent).toContain('SEGREDO');

    type('input[autocomplete="one-time-code"]', '123456');
    submit();
    http
      .expectOne('/api/account/totp/confirm')
      .flush({ recoveryCodes: ['ABCDEFGHIJKLMNOP', 'QRSTUVWXYZ234567'] });
    await settle();
    expect(element.textContent).toContain('ABCD-EFGH-IJKL-MNOP');
    expect(element.textContent).toContain('QRST-UVWX-YZ23-4567');

    click('Já guardei');
    await answerState(app, ON);
    expect(element.textContent).toContain('Restam 10 códigos');
  });

  it('cadastra uma passkey com nome e mostra na lista', async () => {
    const credential = {
      id: 'abc',
      rawId: 'abc',
      type: 'public-key' as const,
      clientExtensionResults: {},
      response: { clientDataJSON: 'e30', attestationObject: 'oA' },
    };
    const create = vi.spyOn(PasskeyDevice.prototype, 'create').mockResolvedValue(credential);
    const app = await open(OFF);
    const { click, element, http, settle, type } = app;
    click('Adicionar passkey');
    await settle();
    click('Continuar');
    await settle();
    expect(element.textContent).toContain('Informe um nome');
    http.expectNone('/api/account/passkeys/options');

    type('app-passkeys input', 'Notebook');
    click('Continuar');
    http.expectOne('/api/account/passkeys/options').flush({ challenge: 'x' });
    const saved = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: '/api/account/passkeys' }),
    );
    expect(create).toHaveBeenCalledWith({ challenge: 'x' });
    expect(saved.request.body).toEqual({ name: 'Notebook', credential });
    saved.flush(null, { status: 204, statusText: 'No Content' });
    await answerPasskeys(app, [NOTEBOOK]);
    expect(element.querySelector('app-passkeys shy-list-item')?.textContent).toContain(
      'Ainda não usada.',
    );
  });

  it('avisa quando a pessoa cancela no dispositivo', async () => {
    const cancelled = Object.assign(new Error('x'), { name: 'NotAllowedError' });
    vi.spyOn(PasskeyDevice.prototype, 'create').mockRejectedValue(cancelled);
    const { click, element, http, settle, type } = await open(OFF);
    click('Adicionar passkey');
    await settle();
    type('app-passkeys input', 'Notebook');
    click('Continuar');
    http.expectOne('/api/account/passkeys/options').flush({ challenge: 'x' });
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('não foi confirmada');
  });

  it('remove uma passkey depois de confirmar', async () => {
    const app = await open(OFF, [NOTEBOOK]);
    const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(true);
    app.click('Remover');
    expect(confirm).toHaveBeenCalledOnce();
    const removed = await vi.waitFor(() => app.http.expectOne('/api/account/passkeys/abc'));
    expect(removed.request.method).toBe('DELETE');
    removed.flush(null, { status: 204, statusText: 'No Content' });
    await answerPasskeys(app, []);
    expect(app.element.querySelector('app-passkeys shy-list-item')).toBeNull();
  });

  it('confirma a identidade e repete a ação sozinha', async () => {
    const { click, http, settle } = await open(OFF);
    const confirm = vi.spyOn(TestBed.inject(Identity), 'confirm').mockResolvedValue(true);
    click('Ativar');
    http.expectOne('/api/account/totp').flush(...CONFIRMATION_REQUIRED);
    const repeated = await vi.waitFor(() => http.expectOne('/api/account/totp'));
    expect(confirm).toHaveBeenCalledOnce();
    repeated.flush({ secret: 'SEGREDO', uri: 'otpauth://totp/x' });
    await settle();
    expect(document.body.textContent).not.toContain('Não foi possível concluir');
  });

  it('não repete nem mostra erro quando a pessoa desiste de confirmar', async () => {
    const { click, element, http, settle } = await open(OFF);
    vi.spyOn(TestBed.inject(Identity), 'confirm').mockResolvedValue(false);
    click('Ativar');
    http.expectOne('/api/account/totp').flush(...CONFIRMATION_REQUIRED);
    await settle();
    http.expectNone('/api/account/totp');
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('volta para a entrada se a sessão foi encerrada em outro lugar', async () => {
    const { click, http, reloadAt, settle } = await open(OFF);
    click('Ativar');
    http
      .expectOne('/api/account/totp')
      .flush(
        { error: { code: 'not_signed_in', message: 'x' } },
        { status: 401, statusText: 'Unauthorized' },
      );
    await settle();
    expect(reloadAt).toHaveBeenCalledWith('/login');
  });

  it('manda o link ao e-mail de recuperação, e mostra o que falta', async () => {
    const app = await open(OFF);
    app.type('app-recovery-email input', 'ana@example.org');
    app.click('Enviar link');
    const request = app.http.expectOne({ method: 'PUT', url: '/api/account/recovery-email' });
    expect(request.request.body).toEqual({ email: 'ana@example.org', locale: 'pt-BR' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await answerState(app, { ...OFF, pendingRecoveryEmail: 'ana@example.org' });
    expect(app.element.textContent).toContain('Abra o link que foi para ana@example.org');
    expect(app.element.querySelector('app-recovery-email [aria-invalid="true"]')).toBeNull();
  });

  it('remove o e-mail de recuperação depois de confirmar', async () => {
    const app = await open({ ...OFF, recoveryEmail: 'ana@example.org' });
    const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);
    app.click('Remover e-mail');
    await app.settle();
    app.http.expectNone('/api/account/recovery-email');
    confirm.mockResolvedValue(true);
    app.click('Remover e-mail');
    await vi.waitFor(() => {
      app.http
        .expectOne({ method: 'DELETE', url: '/api/account/recovery-email' })
        .flush(null, { status: 204, statusText: 'No Content' });
    });
    await answerState(app, OFF);
    expect(app.element.textContent).not.toContain('ana@example.org');
  });
});
