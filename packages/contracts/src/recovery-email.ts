import * as z from 'zod';

import { emailSchema, newPasswordSchema } from './auth';
import { pushLocaleSchema } from './push';
import './zod-config';

/** Quanto tempo valem os links que vão por e-mail. */
export const RESET_LINK_MINUTES = 30;
export const CONFIRMATION_LINK_HOURS = 24;

/** Em hexadecimal: um `-` no fim ficaria fora do link que o programa de e-mail reconhece. */
const linkTokenSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** `PUT /api/account/recovery-email`: manda um link ao endereço, que só vale depois de aberto. */
export const recoveryEmailRequestSchema = z.strictObject({
  email: emailSchema,
  /** Idioma do e-mail. */
  locale: pushLocaleSchema,
});
export type RecoveryEmailRequest = z.infer<typeof recoveryEmailRequestSchema>;

/** `POST /api/recovery-email/confirm` */
export const recoveryEmailConfirmationSchema = z.strictObject({ token: linkTokenSchema });

/** `POST /api/password-reset`: a resposta é a mesma, exista ou não a conta. */
export const passwordResetRequestSchema = z.strictObject({
  email: emailSchema,
  locale: pushLocaleSchema,
});
export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;

/** `POST /api/password-reset/complete` */
export const passwordResetSchema = z.strictObject({
  token: linkTokenSchema,
  password: newPasswordSchema,
});
export type PasswordReset = z.infer<typeof passwordResetSchema>;
