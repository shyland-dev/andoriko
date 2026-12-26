import * as z from 'zod';

import { draftIdSchema } from './draft-id';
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

/** O que aconteceu com a cópia de cada destinatário, depois de `sent`. */
export const deliveryStatusSchema = z.enum([
  /** O servidor de destino pediu para esperar. O provedor continua tentando. */
  'delayed',
  'delivered',
  'bounced',
  /** Entregue, e marcada como spam por quem recebeu. */
  'complained',
]);
export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>;

export const deliverySchema = z.strictObject({
  status: deliveryStatusSchema,
  /** Resposta do servidor de destino, como ela veio. */
  detail: z.string(),
});
export type Delivery = z.infer<typeof deliverySchema>;

export const sendFailureSchema = z.enum([
  'sender_not_configured',
  /** O provedor não aceitou a chave ou a senha guardada. */
  'credential_refused',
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
  /**
   * Rascunho de onde a mensagem veio, enquanto ela não sai. Só vem para quem enviou, que com ele
   * pode editar ou enviar de novo.
   */
  draftId: draftIdSchema.nullable(),
});
export type Outgoing = z.infer<typeof outgoingSchema>;

/** O que deu errado com uma enviada. `bounced` diz que ela não chegou a algum destinatário. */
export const sendProblemSchema = z.enum(['failed', 'unknown', 'bounced']);
export type SendProblem = z.infer<typeof sendProblemSchema>;
