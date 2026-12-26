import * as z from 'zod';

import { setupRequestSchema, signInRequestSchema } from './auth';
import './zod-config';

/** `POST /api/account/confirmation`: confirma a identidade sem sair, com senha e segundo fator. */
export const identityConfirmationSchema = signInRequestSchema.omit({ email: true });
export type IdentityConfirmation = z.infer<typeof identityConfirmationSchema>;

/** `PUT /api/account/profile`: trocar o e-mail exige identidade confirmada há pouco. */
export const profileSchema = setupRequestSchema.pick({ name: true, email: true });
export type Profile = z.infer<typeof profileSchema>;

/** `PUT /api/account/password`: encerra as outras sessões. */
export const passwordChangeSchema = setupRequestSchema.pick({ password: true });
export type PasswordChange = z.infer<typeof passwordChangeSchema>;

export const activeSessionSchema = z.strictObject({
  id: z.string(),
  /** Vazios quando o navegador não se identifica de um jeito conhecido. */
  browser: z.string().nullable(),
  system: z.string().nullable(),
  createdAt: z.int(),
  /** Aproximado: gravado no máximo uma vez por hora. */
  lastSeenAt: z.int(),
  current: z.boolean(),
});
export type ActiveSession = z.infer<typeof activeSessionSchema>;

/** `GET /api/account/sessions` */
export const sessionListSchema = z.strictObject({ sessions: z.array(activeSessionSchema) });
export type SessionList = z.infer<typeof sessionListSchema>;
