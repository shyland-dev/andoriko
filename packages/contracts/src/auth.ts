import * as z from 'zod';

import { pictureIdSchema } from './picture';
import './zod-config';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const userIdSchema = z.uuid({ version: 'v7' }).brand<'UserId'>();
export type UserId = z.infer<typeof userIdSchema>;

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** Do que pode menos ao que pode mais. O papel não dá acesso a mensagem nenhuma. */
export const roleSchema = z.enum(['member', 'admin', 'owner']);
export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.strictObject({
  id: userIdSchema,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  /** Vazio: a interface mostra as iniciais. */
  picture: pictureIdSchema.nullable(),
});
export type User = z.infer<typeof userSchema>;

export function hasRole({ role }: Pick<User, 'role'>, minimum: Role): boolean {
  return roleSchema.options.indexOf(role) >= roleSchema.options.indexOf(minimum);
}

export const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** Código copiado à mão: espaços, hífens e caixa não importam. */
const typedCodeSchema = z.string().transform((value) => value.replace(/[\s-]/g, '').toUpperCase());

/** Código de uso único gerado na instalação. */
export const setupCodeSchema = typedCodeSchema.pipe(z.string().regex(/^[0-9A-Z]{20,64}$/));

const totpCodeSchema = typedCodeSchema.pipe(z.string().regex(/^\d{6}$/));

/** Código do aplicativo (6 dígitos) ou código de recuperação (16 caracteres). */
const secondFactorSchema = typedCodeSchema.pipe(z.string().regex(/^(\d{6}|[A-Z2-7]{16})$/));

/** O que a pessoa informa ao criar a conta. */
export const newAccountFields = {
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: newPasswordSchema,
};

/** `POST /api/setup`: cria o dono da instalação. */
export const setupRequestSchema = z.strictObject({ code: setupCodeSchema, ...newAccountFields });
export type SetupRequest = z.infer<typeof setupRequestSchema>;

/** `POST /api/session`: entra com senha. O tamanho mínimo não é conferido aqui. */
export const signInRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  /** Pedido pela API, com `second_factor_required`, quando a conta usa verificação em duas etapas. */
  secondFactor: secondFactorSchema.optional(),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** `GET /api/session`: diz à interface qual tela abrir. */
export const sessionStateSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('setup') }),
  z.strictObject({ status: z.literal('signed_out') }),
  z.strictObject({ status: z.literal('signed_in'), user: userSchema }),
]);
export type SessionState = z.infer<typeof sessionStateSchema>;

/** `POST /api/recovery`: volta a entrar sem a senha e sem o segundo fator. */
export const recoveryRequestSchema = z.strictObject({
  email: emailSchema,
  recoveryKey: typedCodeSchema.pipe(z.string().regex(/^[A-Z2-7]{32}$/)),
  password: newPasswordSchema,
});
export type RecoveryRequest = z.infer<typeof recoveryRequestSchema>;

/** Resposta ao configurar e ao recuperar a conta. A chave só aparece aqui, uma vez. */
export const accountOpenedSchema = z.strictObject({ user: userSchema, recoveryKey: z.string() });
export type AccountOpened = z.infer<typeof accountOpenedSchema>;

/** `GET /api/account/security` */
export const securityStateSchema = z.strictObject({
  totpEnabled: z.boolean(),
  recoveryCodesLeft: z.int().min(0),
  hasRecoveryKey: z.boolean(),
  /** Recebe o link para trocar a senha. Só existe depois de confirmado. */
  recoveryEmail: z.string().nullable(),
  /** Já recebeu o link de confirmação, ainda não aberto. */
  pendingRecoveryEmail: z.string().nullable(),
});
export type SecurityState = z.infer<typeof securityStateSchema>;

/** `POST /api/account/totp`: começa a ativação. Só vale depois de confirmar um código. */
export const totpEnrollmentSchema = z.strictObject({ secret: z.string(), uri: z.string() });
export type TotpEnrollment = z.infer<typeof totpEnrollmentSchema>;

/** `POST /api/account/totp/confirm` */
export const totpConfirmationSchema = z.strictObject({ code: totpCodeSchema });

/** Códigos novos, mostrados uma vez. Os anteriores deixam de valer. */
export const recoveryCodesSchema = z.strictObject({ recoveryCodes: z.array(z.string()) });
export type RecoveryCodes = z.infer<typeof recoveryCodesSchema>;

/** `POST /api/account/recovery-key`: troca a chave de recuperação. */
export const recoveryKeySchema = z.strictObject({ recoveryKey: z.string() });
export type RecoveryKey = z.infer<typeof recoveryKeySchema>;
