import * as z from 'zod';

import './zod-config';

const base64Url = z
  .string()
  .regex(/^[\w-]+$/)
  .max(16_384);

/**
 * O que o navegador devolve. Campos que o Worker não usa são descartados, e a assinatura e o
 * conteúdo são conferidos nele.
 */
const credentialSchema = z.object({
  id: base64Url,
  rawId: base64Url,
  type: z.literal('public-key'),
});

/** `POST /api/account/passkeys`: cadastra a passkey criada pelo navegador. */
export const passkeyRegistrationSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  credential: credentialSchema.extend({
    response: z.object({
      clientDataJSON: base64Url,
      attestationObject: base64Url,
    }),
  }),
});
export type PasskeyRegistration = z.input<typeof passkeyRegistrationSchema>;

/** `POST /api/session/passkey`: entra com uma passkey. */
export const passkeySignInSchema = z.strictObject({
  credential: credentialSchema.extend({
    response: z.object({
      clientDataJSON: base64Url,
      authenticatorData: base64Url,
      signature: base64Url,
    }),
  }),
});
export type PasskeySignIn = z.input<typeof passkeySignInSchema>;

export const passkeySchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  createdAt: z.int(),
  lastUsedAt: z.int().nullable(),
});
export type Passkey = z.infer<typeof passkeySchema>;

/** `GET /api/account/passkeys` */
export const passkeyListSchema = z.strictObject({ passkeys: z.array(passkeySchema) });
export type PasskeyList = z.infer<typeof passkeyListSchema>;
