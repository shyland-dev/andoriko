import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type * as z from 'zod';

import { HttpError } from './errors';

/** Para rotas que só recebem formulários. */
export const smallBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: () => {
    throw new HttpError(413, 'request_too_large', 'Dados grandes demais');
  },
});

/** Lê e valida o corpo. O motivo da recusa não é detalhado: a interface valida com o mesmo schema. */
export async function readJson<T extends z.ZodType>(
  context: Context,
  schema: T,
): Promise<z.output<T>> {
  const body: unknown = await context.req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, 'invalid_request', 'Dados inválidos');
  return result.data;
}
