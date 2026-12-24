import { LIVE_CHANGED, LIVE_PING, LIVE_PONG } from '@andoriko/contracts';
import { DurableObject } from 'cloudflare:workers';

import type { Env } from '../../env';

/** As abas abertas de uma pessoa. Entre um aviso e outro, o objeto dorme e não gera custo. */
export class LiveUpdates extends DurableObject<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE_PING, LIVE_PONG));
  }

  /** Só a rota chama, já com a sessão conferida. */
  override fetch(request: Request): Response {
    const client = new URL(request.url).searchParams.get('client');
    const { 0: browser, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, client === null ? [] : [client]);
    return new Response(null, { status: 101, webSocket: browser });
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
