import * as z from 'zod';

import { suppressedAddressSchema } from './suppressed-address';
import './zod-config';

/** Formato único de erro da API. A interface traduz pelo `code`; `message` é só para diagnóstico. */
export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().regex(/^[a-z]+(_[a-z]+)*$/),
    message: z.string().min(1),
    /** Só em `recipients_suppressed`. */
    suppressed: z.array(suppressedAddressSchema).optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
