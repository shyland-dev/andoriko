import * as z from 'zod';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const userIdSchema = z.uuid({ version: 'v7' }).brand<'UserId'>();
export type UserId = z.infer<typeof userIdSchema>;

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const userSchema = z.strictObject({
  id: userIdSchema,
  name: z.string(),
  email: z.string(),
});
export type User = z.infer<typeof userSchema>;

/** Código de uso único gerado na instalação. Espaços, hífens e caixa não importam ao digitar. */
export const setupCodeSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[0-9A-Z]{20,64}$/));

/** `POST /api/setup`: cria o dono da instalação. */
export const setupRequestSchema = z.strictObject({
  code: setupCodeSchema,
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});
export type SetupRequest = z.infer<typeof setupRequestSchema>;

/** `POST /api/session`: entra com senha. O tamanho mínimo não é conferido aqui. */
export const signInRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** `GET /api/session`: diz à interface qual tela abrir. */
export const sessionStateSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('setup') }),
  z.strictObject({ status: z.literal('signed_out') }),
  z.strictObject({ status: z.literal('signed_in'), user: userSchema }),
]);
export type SessionState = z.infer<typeof sessionStateSchema>;
