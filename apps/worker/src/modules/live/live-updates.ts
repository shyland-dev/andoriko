import {
  LIVE_CHANGED,
  LIVE_CHECK_EVERY,
  LIVE_HIDDEN,
  LIVE_PING,
  LIVE_PONG,
  LIVE_VISIBLE,
} from '@andoriko/contracts';
import { DurableObject } from 'cloudflare:workers';

import type { Env } from '../../env';

/** Um computador suspenso não avisa que a tela apagou: ele só para de responder. */
const SILENCE_LIMIT = LIVE_CHECK_EVERY * 1.5;

/** Guardado na conexão, para sobreviver quando o objeto dorme. */
interface Screen {
  session: string;
  isVisible: boolean;
  changedAt: number;
}

/** As abas abertas de uma pessoa. Entre um aviso e outro, o objeto dorme e não gera custo. */
export class LiveUpdates extends DurableObject<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE_PING, LIVE_PONG));
  }

  /** Só a rota chama, já com a sessão conferida. */
  override fetch(request: Request): Response {
    const { searchParams } = new URL(request.url);
    const client = searchParams.get('client');
    const session = searchParams.get('session') ?? '';
    const { 0: browser, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, client === null ? [] : [client]);
    this.remember(server, { session, isVisible: false });
    return new Response(null, { status: 101, webSocket: browser });
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    if (data !== LIVE_VISIBLE && data !== LIVE_HIDDEN) return;
    const { session } = this.screenOf(socket);
    this.remember(socket, { session, isVisible: data === LIVE_VISIBLE });
  }

  /** Sessões com alguma tela à vista. */
  listWatching(): string[] {
    const limit = Date.now() - SILENCE_LIMIT;
    return this.ctx.getWebSockets().flatMap((socket) => {
      const { session, isVisible, changedAt } = this.screenOf(socket);
      const answeredAt = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
      return isVisible && Math.max(changedAt, answeredAt) > limit ? [session] : [];
    });
  }

  private screenOf(socket: WebSocket): Screen {
    const screen = socket.deserializeAttachment() as Screen | null;
    return screen ?? { session: '', isVisible: false, changedAt: 0 };
  }

  private remember(socket: WebSocket, screen: Omit<Screen, 'changedAt'>): void {
    socket.serializeAttachment({ ...screen, changedAt: Date.now() } satisfies Screen);
  }

  notify(changedBy?: string): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (changedBy !== undefined && this.ctx.getTags(socket).includes(changedBy)) continue;
      try {
        socket.send(LIVE_CHANGED);
      } catch {
        // Fechou agora há pouco: ao reconectar, a aba lê tudo de novo.
      }
    }
  }
}
