import type { Context } from 'hono';
import type * as z from 'zod';

import { HttpError } from './errors';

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
