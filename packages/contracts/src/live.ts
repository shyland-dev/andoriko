/**
 * `GET /api/live` (WebSocket). O aviso não tem conteúdo: diz só que algo mudou, e a interface lê de
 * novo pela API, que confere o acesso.
 */
export const LIVE_CHANGED = 'changed';

/** A interface confere se a conexão continua viva. A resposta não acorda o servidor. */
export const LIVE_PING = 'ping';
export const LIVE_PONG = 'pong';

/** Identifica a aba que fez a mudança, para ela não ser avisada do que já mostrou. */
export const CLIENT_HEADER = 'Andoriko-Client';
