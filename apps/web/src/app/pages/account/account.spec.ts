import { TestBed } from '@angular/core/testing';
import type { ActiveSession } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { openApp, SIGNED_IN, USER, type OpenedApp } from '../../../testing/open-app';

const CURRENT: ActiveSession = {
  id: 'a',
  browser: 'Firefox',
  system: 'Linux',
  createdAt: 0,
  lastSeenAt: 0,
  current: true,
};
const OTHER: ActiveSession = { ...CURRENT, id: 'b', browser: null, system: null, current: false };
const NO_CONTENT = { status: 204, statusText: 'No Content' };

async function answerSessions({ http, settle }: OpenedApp, sessions: ActiveSession[]) {
  await vi.waitFor(() => {
    http.expectOne({ method: 'GET', url: '/api/account/sessions' }).flush({ sessions });
  });
  await settle();
}

async function open(sessions: ActiveSession[]): Promise<OpenedApp> {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/account');
  await answerSessions(app, sessions);
  return app;
}

const submit = (app: OpenedApp, form: string) =>
  app.element
    .querySelector(`${form} form`)
    ?.dispatchEvent(new Event('submit', { cancelable: true }));

describe('Account', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('salva o perfil e mostra o que a API gravou', async () => {
    const app = await open([CURRENT]);
    const email = app.element.querySelector<HTMLInputElement>('input[type="email"]');
    expect(email?.value).toBe(USER.email);
    app.type('input[type="email"]', 'NOVA@example.com');
    submit(app, 'app-profile-form');
    const request = app.http.expectOne('/api/account/profile');
    expect(request.request.body).toEqual({ name: 'Ana', email: 'NOVA@example.com' });
    request.flush({ ...USER, email: 'nova@example.com' });
    await app.settle();
    expect(email?.value).toBe('nova@example.com');
    expect(app.element.textContent).toContain('Perfil salvo.');
  });

  it('troca a senha e atualiza as sessões', async () => {
    const app = await open([CURRENT, OTHER]);
    app.type('input[autocomplete="new-password"]', 'curta');
    submit(app, 'app-password-form');
    await app.settle();
    app.http.expectNone('/api/account/password');
    app.type('input[autocomplete="new-password"]', 'outra frase bem longa');
    submit(app, 'app-password-form');
    app.http.expectOne('/api/account/password').flush(null, NO_CONTENT);
    await answerSessions(app, [CURRENT]);
    expect(app.element.textContent).toContain('Senha trocada.');
    expect(app.element.querySelectorAll('shy-list-item')).toHaveLength(1);
  });

  it('encerra uma sessão, mas não oferece encerrar a atual', async () => {
    const app = await open([CURRENT, OTHER]);
    const [current, other] = app.element.querySelectorAll('shy-list-item');
    expect(current?.textContent).toContain('Firefox no Linux');
    expect(current?.querySelector('button')).toBeNull();
    expect(other?.textContent).toContain('Dispositivo desconhecido');
    other?.querySelector('button')?.click();
    app.http.expectOne('/api/account/sessions/b').flush(null, NO_CONTENT);
    await answerSessions(app, [CURRENT]);
    expect(app.element.textContent).not.toContain('Encerrar as outras');
  });

  it('encerra todas as outras depois de confirmar', async () => {
    const app = await open([CURRENT, OTHER]);
    vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(true);
    app.click('Encerrar as outras');
    const request = await vi.waitFor(() =>
      app.http.expectOne({ method: 'DELETE', url: '/api/account/sessions' }),
    );
    request.flush(null, NO_CONTENT);
    await answerSessions(app, [CURRENT]);
    expect(app.element.querySelectorAll('shy-list-item')).toHaveLength(1);
  });
});
