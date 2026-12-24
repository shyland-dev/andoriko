import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { SessionState, User, UserId } from '@andoriko/contracts';

import { App } from '../app/app';
import { appConfig } from '../app/app.config';
import { I18n } from '../app/i18n/i18n';
import { RELOAD_AT } from '../app/session/session';

export const USER: User = {
  id: '019b4d5e-0000-7000-8000-000000000001' as UserId,
  name: 'Ana',
  email: 'ana@example.com',
};
export const SIGNED_IN: SessionState = { status: 'signed_in', user: USER };

export interface OpenedApp {
  /** Resposta das próximas leituras de `GET /api/session`. */
  session: SessionState | 'error';
  element: HTMLElement;
  http: HttpTestingController;
  router: Router;
  reloadAt: ReturnType<typeof vi.fn>;
  /** Espera as promessas e atualiza a tela. */
  settle: () => Promise<void>;
  type: (selector: string, value: string) => void;
  /** Clica no botão com o texto pedido, inclusive dentro de um diálogo. */
  click: (text: string) => void;
  submit: () => void;
}

/** Abre o app inteiro em um endereço, com a resposta de `GET /api/session` escolhida. */
export async function openApp(url: string, session: SessionState | 'error'): Promise<OpenedApp> {
  const reloadAt = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      { provide: RELOAD_AT, useValue: reloadAt },
    ],
  });
  TestBed.inject(I18n).setLocale('pt-BR');
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(App);
  const element = fixture.nativeElement as HTMLElement;

  const answerReads = () => {
    http.match('/api/health').forEach((request) => {
      request.flush({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });
    });
    http.match({ method: 'GET', url: '/api/session' }).forEach((request) => {
      if (app.session === 'error') request.flush('', { status: 500, statusText: 'Erro' });
      else request.flush(app.session);
    });
  };
  // Avança até nada mais estar pendente: a rota carrega, a página abre e só então pede seus dados.
  const settle = async () => {
    // Limite por tempo, não por voltas: a primeira carga de uma rota demora mais no CI.
    const deadline = Date.now() + 4_000;
    for (let turn = 0; Date.now() < deadline; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      answerReads();
      if (turn > 0 && fixture.isStable()) return;
    }
    throw new Error('A tela não terminou de carregar');
  };

  const app: OpenedApp = {
    session,
    element,
    http,
    router,
    reloadAt,
    settle,
    type: (selector, value) => {
      const input = element.querySelector<HTMLInputElement>(selector);
      if (input === null) throw new Error(`Campo não encontrado: ${selector}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    },
    click: (text) => {
      const scope = document.querySelector('dialog[open]') ?? element;
      const button = [...scope.querySelectorAll('button')].find((item) =>
        item.textContent.includes(text),
      );
      if (button === undefined) throw new Error(`Botão não encontrado: ${text}`);
      button.click();
    },
    submit: () => {
      element.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    },
  };

  const navigation = router.navigateByUrl(url);
  await settle();
  await navigation;
  return app;
}
