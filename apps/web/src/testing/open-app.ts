import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { HttpRequest } from '@angular/common/http';
import type {
  Mailbox,
  MessageBody,
  MessagePage,
  SessionState,
  Thread,
  User,
  UserId,
} from '@andoriko/contracts';

import { App } from '../app/app';
import { appConfig } from '../app/app.config';
import { I18n } from '../app/i18n/i18n';
import { OPEN_SOCKET } from '../app/live/live';
import { RELOAD_AT } from '../app/session/session';
import { FakeSocket } from './fake-socket';

export const USER: User = {
  id: '019b4d5e-0000-7000-8000-000000000001' as UserId,
  name: 'Ana',
  email: 'ana@example.com',
  role: 'owner',
  picture: null,
};
export const SIGNED_IN: SessionState = { status: 'signed_in', user: USER };

export interface OpenedApp {
  /** Resposta das próximas leituras de `GET /api/session`. */
  session: SessionState | 'error';
  /** Resposta das próximas leituras de `GET /api/mailboxes`. */
  mailboxes: Mailbox[];
  /** Responde a lista e a busca de mensagens. Sem valor, o pedido falha. */
  list: (request: HttpRequest<unknown>) => MessagePage | undefined;
  /** Responde `GET /api/threads/:id`. Sem valor, a conversa não existe. */
  thread: (id: string) => Thread | undefined;
  /** Responde `GET /api/messages/:id/body`. Sem valor, o pedido falha. */
  body: (id: string) => MessageBody | undefined;
  /** Responde as imagens, dos anexos e de fora. Sem valor, o pedido falha. */
  image: (request: HttpRequest<unknown>) => Blob | undefined;
  element: HTMLElement;
  http: HttpTestingController;
  router: Router;
  /** Conexão do tempo real. Só abre se o teste pedir. */
  socket: FakeSocket;
  reloadAt: ReturnType<typeof vi.fn>;
  /** Espera as promessas e atualiza a tela. */
  settle: () => Promise<void>;
  type: (selector: string, value: string) => void;
  /** Clica no botão com o texto pedido, inclusive dentro de um diálogo. */
  click: (text: string) => void;
  submit: () => void;
}

/** Abre o app inteiro em um endereço, com a resposta de `GET /api/session` escolhida. */
export async function openApp(
  url: string,
  session: SessionState | 'error',
  options: Partial<Pick<OpenedApp, 'mailboxes' | 'list' | 'thread' | 'body' | 'image'>> = {},
): Promise<OpenedApp> {
  const reloadAt = vi.fn();
  const socket = new FakeSocket();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      { provide: OPEN_SOCKET, useValue: () => socket },
      { provide: RELOAD_AT, useValue: reloadAt },
    ],
  });
  void TestBed.inject(I18n).setLocale('pt-BR');
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(App);
  const element = fixture.nativeElement as HTMLElement;

  const answerReads = () => {
    const health = http.match('/api/health');
    health.forEach((request) => {
      request.flush({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });
    });
    const sessions = http.match({ method: 'GET', url: '/api/session' });
    sessions.forEach((request) => {
      if (app.session === 'error') request.flush('', { status: 500, statusText: 'Erro' });
      else request.flush(app.session);
    });
    return health.length + sessions.length;
  };
  const answerMail = () => {
    const mailboxes = http.match('/api/mailboxes');
    mailboxes.forEach((request) => {
      request.flush({ mailboxes: app.mailboxes });
    });
    const lists = http.match(
      ({ url }) => url === '/api/messages' || url === '/api/messages/search',
    );
    lists.forEach((request) => {
      const page = app.list(request.request);
      if (page === undefined) request.flush('', { status: 500, statusText: 'Erro' });
      else request.flush(page);
    });
    return mailboxes.length + lists.length;
  };
  const answerConversation = () => {
    const requests = http.match(
      ({ url }) =>
        url.startsWith('/api/threads/') || /\/(body|remote-image|attachments\/\d+)$/.test(url),
    );
    requests.forEach((pending) => {
      const { request } = pending;
      const id = request.url.split('/')[3] ?? '';
      const answer = request.url.startsWith('/api/threads/')
        ? app.thread(id)
        : request.url.endsWith('/body')
          ? app.body(id)
          : app.image(request);
      const failure = { status: 404, statusText: 'Erro' };
      if (answer !== undefined) pending.flush(answer);
      else pending.flush(request.responseType === 'blob' ? new Blob() : '', failure);
    });
    return requests.length;
  };
  // Avança até nada mais estar pendente: a rota carrega, a página abre e só então pede seus dados.
  const settle = async () => {
    // Limite por tempo, não por voltas: a primeira carga de uma rota demora mais no CI.
    const deadline = Date.now() + 4_000;
    for (let turn = 0; Date.now() < deadline; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      // Uma resposta só chega à tela na volta seguinte.
      const answered = answerReads() + answerMail() + answerConversation();
      if (turn > 0 && answered === 0 && fixture.isStable()) return;
    }
    throw new Error('A tela não terminou de carregar');
  };

  const app: OpenedApp = {
    session,
    mailboxes: options.mailboxes ?? [],
    list: options.list ?? (() => ({ messages: [], nextCursor: null })),
    thread: options.thread ?? (() => undefined),
    body: options.body ?? (() => undefined),
    image: options.image ?? (() => undefined),
    element,
    http,
    router,
    socket,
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
