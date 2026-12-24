import type { SecurityState } from '@andoriko/contracts';

import { openApp, SIGNED_IN, type OpenedApp } from '../../../testing/open-app';

const OFF: SecurityState = { totpEnabled: false, recoveryCodesLeft: 0, hasRecoveryKey: true };
const ON: SecurityState = { totpEnabled: true, recoveryCodesLeft: 10, hasRecoveryKey: true };

/** Responde à leitura do estado, que só acontece depois de a página abrir. */
async function answerState({ http, settle }: OpenedApp, state: SecurityState): Promise<void> {
  await vi.waitFor(() => {
    http.expectOne('/api/account/security').flush(state);
  });
  await settle();
}

async function open(state: SecurityState): Promise<OpenedApp> {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/security');
  await answerState(app, state);
  return app;
}

describe('Security', () => {
  afterEach(() => {
    document.querySelectorAll('dialog').forEach((dialog) => {
      dialog.remove();
    });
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

  it('explica quando é preciso entrar de novo', async () => {
    const { click, element, http, settle } = await open(OFF);
    click('Ativar');
    http
      .expectOne('/api/account/totp')
      .flush(
        { error: { code: 'recent_sign_in_required', message: 'x' } },
        { status: 403, statusText: 'Forbidden' },
      );
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('entre de novo');
  });
});
