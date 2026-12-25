import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
  LIVE_CHANGED,
  LIVE_CHECK_EVERY,
  LIVE_HIDDEN,
  LIVE_PING,
  LIVE_VISIBLE,
} from '@andoriko/contracts';

export const OPEN_SOCKET = new InjectionToken<(path: string) => WebSocket>('OPEN_SOCKET', {
  factory: () => (path) => new WebSocket(path),
});

/** Uma conexão que caiu sem avisar continua "aberta": quem não responde a tempo é trocada. */
const ANSWER_WITHIN = 10_000;
const FIRST_RETRY = 1_000;
const LAST_RETRY = 60_000;
/** Várias mensagens seguidas viram uma leitura só. */
const GROUP_FOR = 400;

/** Avisos de que algo mudou no servidor, com reconexão. */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly document = inject(DOCUMENT);
  private readonly openSocket = inject(OPEN_SOCKET);
  private readonly changesState = signal(0);

  private isStarted = false;
  private socket: WebSocket | undefined;
  private failures = 0;
  private hasPending = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private groupTimer: ReturnType<typeof setTimeout> | undefined;
  private answerTimer: ReturnType<typeof setTimeout> | undefined;
  private checkTimer: ReturnType<typeof setInterval> | undefined;

  /** Vai junto das mudanças feitas aqui, para esta aba não ser avisada delas. */
  readonly client = crypto.randomUUID();
  /** Aumenta quando é hora de ler de novo. */
  readonly changes = this.changesState.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stop();
    });
  }

  start(): void {
    if (this.isStarted) return;
    this.isStarted = true;
    this.document.addEventListener('visibilitychange', this.wake);
    this.document.defaultView?.addEventListener('online', this.wake);
    this.checkTimer = setInterval(() => {
      this.check();
    }, LIVE_CHECK_EVERY);
    this.connect();
  }

  stop(): void {
    this.isStarted = false;
    this.document.removeEventListener('visibilitychange', this.wake);
    this.document.defaultView?.removeEventListener('online', this.wake);
    clearInterval(this.checkTimer);
    clearTimeout(this.retryTimer);
    clearTimeout(this.groupTimer);
    this.groupTimer = undefined;
    this.leave();
  }

  /** De volta à aba ou à rede: não espera a próxima tentativa. */
  private readonly wake = (): void => {
    this.reportVisibility();
    if (this.document.hidden) return;
    if (this.socket === undefined) this.connect();
    else this.check();
    if (this.hasPending) this.announce();
  };

  /** O servidor não manda notificação para o aparelho que está com o Andoriko na tela. */
  private reportVisibility(): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(this.document.hidden ? LIVE_HIDDEN : LIVE_VISIBLE);
  }

  private connect(): void {
    clearTimeout(this.retryTimer);
    const socket = this.openSocket(`/api/live?client=${this.client}`);
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (socket !== this.socket) return;
      this.failures = 0;
      this.reportVisibility();
      // O que mudou sem conexão não é avisado depois.
      this.announce();
    });
    socket.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
      if (socket !== this.socket) return;
      clearTimeout(this.answerTimer);
      this.answerTimer = undefined;
      if (data === LIVE_CHANGED) this.announce();
    });
    socket.addEventListener('close', () => {
      if (socket === this.socket) this.reconnect();
    });
  }

  private reconnect(): void {
    this.leave();
    const wait = Math.min(LAST_RETRY, FIRST_RETRY * 2 ** this.failures);
    this.failures += 1;
    // Sorteado, para as abas não voltarem todas juntas depois de uma queda.
    this.retryTimer = setTimeout(
      () => {
        this.connect();
      },
      wait * (0.5 + Math.random() / 2),
    );
  }

  private leave(): void {
    clearTimeout(this.answerTimer);
    this.answerTimer = undefined;
    const { socket } = this;
    this.socket = undefined;
    socket?.close();
  }

  private check(): void {
    if (this.socket?.readyState !== WebSocket.OPEN || this.answerTimer !== undefined) return;
    this.socket.send(LIVE_PING);
    this.answerTimer = setTimeout(() => {
      this.reconnect();
    }, ANSWER_WITHIN);
  }

  /** Com a aba escondida, espera a pessoa voltar. */
  private announce(): void {
    this.hasPending = this.document.hidden;
    if (this.hasPending || this.groupTimer !== undefined) return;
    this.groupTimer = setTimeout(() => {
      this.groupTimer = undefined;
      this.changesState.update((changes) => changes + 1);
    }, GROUP_FOR);
  }
}
