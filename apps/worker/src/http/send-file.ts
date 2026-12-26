import type { Context } from 'hono';

/** Imagens que o navegador mostra sem executar nada. SVG fica de fora: pode ter script. */
export const SAFE_IMAGES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

/** `Content-Disposition` de um arquivo para baixar, com qualquer nome. */
export function attachmentHeader(fileName: string): string {
  const name = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename*=UTF-8''${name}`;
}

/** O arquivo vem de fora: sempre baixa, e nunca abre como página no endereço do Andoriko. */
export function sendFile(
  context: Context,
  object: R2ObjectBody,
  { fileName, contentType }: { fileName: string; contentType: string },
): Response {
  return context.body(object.body, 200, {
    'Content-Type': contentType,
    'Content-Length': object.size.toString(),
    'Content-Disposition': attachmentHeader(fileName),
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
  });
}

/** O tipo é o que alguém informou: só o de uma imagem segura chega ao navegador. */
export const toSafeType = (contentType: string): string =>
  SAFE_IMAGES.includes(contentType) ? contentType : 'application/octet-stream';
