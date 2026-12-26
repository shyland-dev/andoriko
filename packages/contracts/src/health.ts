import * as z from 'zod';

import './zod-config';

const healthStatusSchema = z.enum(['ok', 'unavailable']);

/** Resposta pública de `GET /api/health`: sem versão nem detalhe do erro. */
export const healthSchema = z.strictObject({
  status: healthStatusSchema,
  checks: z.strictObject({
    database: healthStatusSchema,
    storage: healthStatusSchema,
  }),
});

export type Health = z.infer<typeof healthSchema>;
