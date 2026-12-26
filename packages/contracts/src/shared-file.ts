import * as z from 'zod';

import './zod-config';

/** O Cloudflare aceita pedidos de até 100 MB nos planos Free e Pro. */
export const MAX_SHARED_FILE_SIZE = 95 * 1024 * 1024;
export const MAX_SHARED_FILES = 20;
/** Por quanto tempo o link abre, a partir do envio. */
export const SHARED_FILE_DAYS = 30;

/**
 * `POST /api/shared-files/:id` descreve o arquivo, e `POST /api/shared-files/:id/download` baixa,
 * com o token em um formulário. O token nunca vai no endereço do pedido, que aparece em log.
 */
export const sharedFileRequestSchema = z.strictObject({
  token: z.string().regex(/^[\w-]{43}$/),
});
export type SharedFileRequest = z.infer<typeof sharedFileRequestSchema>;

export const sharedFileSchema = z.strictObject({
  fileName: z.string(),
  size: z.int().min(0),
  expiresAt: z.int(),
});
export type SharedFile = z.infer<typeof sharedFileSchema>;
