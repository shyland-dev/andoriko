import * as z from 'zod';

import './zod-config';

/** `sent` diz que o provedor aceitou, e não que a mensagem foi entregue. */
export const sendStatusSchema = z.enum([
  /** Espera a hora de sair. Ainda dá para desfazer. */
  'scheduled',
  'sending',
  'sent',
  'failed',
  /** Pode ter saído ou não. Só sai de novo se a pessoa pedir. */
  'unknown',
]);
export type SendStatus = z.infer<typeof sendStatusSchema>;

export const sendFailureSchema = z.enum([
  'sender_not_configured',
  'recipient_refused',
  'limit_reached',
  'too_large',
  'account_suspended',
  'rejected',
  'unavailable',
]);
export type SendFailure = z.infer<typeof sendFailureSchema>;

/** O que só existe em mensagem escrita aqui. */
export const outgoingSchema = z.strictObject({
  status: sendStatusSchema,
  sendAt: z.int(),
  /** Também aparece enquanto o envio é tentado de novo. */
  failure: sendFailureSchema.nullable(),
});
export type Outgoing = z.infer<typeof outgoingSchema>;
