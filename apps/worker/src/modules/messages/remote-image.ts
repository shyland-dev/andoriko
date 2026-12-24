import { parsePublicUrl } from '../../http/public-url';

/** Imagens que o navegador mostra sem executar nada. SVG fica de fora: pode ter script. */
export const SAFE_IMAGES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

export const MAX_REMOTE_IMAGE = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT = 10_000;

export interface RemoteImage {
  contentType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** `undefined` se passar do limite. O tamanho anunciado pode mentir, então vale o que chegou. */
async function readLimited(
  body: ReadableStream<Uint8Array>,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    // Sair do laço cancela o restante.
    if (size > MAX_REMOTE_IMAGE) return undefined;
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Busca uma imagem no lugar da pessoa, para quem enviou não ver o IP nem o navegador dela. Cada
 * redirecionamento passa pela mesma checagem do primeiro endereço. `ownHost` evita que uma
 * mensagem faça o Worker chamar a si mesmo.
 */
export async function fetchRemoteImage(
  address: string,
  ownHost: string,
): Promise<RemoteImage | undefined> {
  const signal = AbortSignal.timeout(TIMEOUT);
  let url = parsePublicUrl(address);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (url === undefined || url.host === ownHost) return undefined;
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { Accept: SAFE_IMAGES.join(', ') },
        signal,
      });
      const location = response.headers.get('Location');
      if (response.status >= 300 && response.status < 400 && location !== null) {
        await response.body?.cancel();
        url = parsePublicUrl(location, url);
        continue;
      }
      const contentType = response.headers.get('Content-Type')?.split(';')[0]?.trim() ?? '';
      if (!response.ok || response.body === null || !SAFE_IMAGES.includes(contentType)) {
        await response.body?.cancel();
        return undefined;
      }
      const bytes = await readLimited(response.body as ReadableStream<Uint8Array>);
      return bytes && { contentType, bytes };
    }
  } catch {
    // Fora do ar ou lento demais. O endereço não vai para o log: pode identificar a pessoa.
  }
  return undefined;
}
