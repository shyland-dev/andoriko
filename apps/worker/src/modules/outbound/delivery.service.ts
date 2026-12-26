import type { DeliveryStatus, SuppressionReason } from '@andoriko/contracts';
import { clip, parseMessageIds } from '@andoriko/core';
import * as z from 'zod';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { notifyMailboxes } from '../live/live.service';
import { isKnownSend, recordDelivery } from './outbound.repository';

const STATUSES = {
  'cf.email.sending.message.deferred': 'delayed',
  'cf.email.sending.message.delivered': 'delivered',
  'cf.email.sending.message.bounced': 'bounced',
  'cf.email.sending.message.failed': 'bounced',
  'cf.email.sending.message.rejected': 'bounced',
  'cf.email.sending.message.complained': 'complained',
} as const satisfies Record<string, DeliveryStatus>;

/** Só o que é usado. O Cloudflare pode acrescentar campos. */
const eventSchema = z.object({
  type: z.enum(Object.keys(STATUSES) as (keyof typeof STATUSES)[]),
  payload: z.object({
    messageId: z.string(),
    recipient: z.string(),
    delivery: z
      .object({
        smtpResponse: z.string().optional(),
        smtpEnhancedStatusCode: z.string().optional(),
      })
      .optional(),
    bounce: z.object({ type: z.string().optional(), reason: z.string().optional() }).optional(),
    rejection: z.object({ detail: z.string().optional() }).optional(),
  }),
});

/**
 * Só o que diz respeito ao endereço. Caixa cheia ou servidor fora do ar passam, e um código `5.7`
 * é uma recusa por política ou autenticação de quem envia.
 */
function toSuppression({
  type,
  payload: { bounce, delivery },
}: z.infer<typeof eventSchema>): SuppressionReason | undefined {
  if (type === 'cf.email.sending.message.complained') return 'complained';
  const isPolicy = delivery?.smtpEnhancedStatusCode?.startsWith('5.7.') ?? false;
  return bounce?.type === 'hard' && !isPolicy ? 'bounced' : undefined;
}

const MAX_DETAIL = 500;
/** O aviso pode chegar antes de a resposta do envio ser gravada. */
const MATCH_WINDOW = 5 * 60_000;
const MATCH_DELAY = 30;

/** Devolve em quantos segundos tentar de novo, ou `undefined` se terminou. */
async function processEvent(env: Env, job: Message): Promise<number | undefined> {
  const event = eventSchema.parse(job.body);
  const { type, payload } = event;
  const [providerId] = parseMessageIds(payload.messageId);
  if (providerId === undefined) return undefined;
  const detail =
    payload.delivery?.smtpResponse ?? payload.bounce?.reason ?? payload.rejection?.detail ?? '';
  const mailboxId = await recordDelivery(env.DB, providerId, {
    address: payload.recipient,
    status: STATUSES[type],
    detail: clip(detail, MAX_DETAIL),
    suppression: toSuppression(event),
  });
  if (mailboxId !== undefined) {
    await notifyMailboxes(env, [mailboxId]);
    return undefined;
  }
  if (await isKnownSend(env.DB, providerId)) return undefined;
  // Outros sistemas podem enviar pelo mesmo domínio: passado o prazo, a mensagem não é daqui.
  return Date.now() - job.timestamp.getTime() < MATCH_WINDOW ? MATCH_DELAY : undefined;
}

/** Atende os avisos de entrega do Cloudflare. */
export async function handleDeliveryBatch(batch: MessageBatch, env: Env): Promise<void> {
  for (const job of batch.messages) {
    try {
      const delaySeconds = await processEvent(env, job);
      if (delaySeconds === undefined) job.ack();
      else job.retry({ delaySeconds });
    } catch (error) {
      if (error instanceof z.ZodError) {
        // Tentar de novo não mudaria o formato. O conteúdo tem endereços e não vai para o log.
        console.error(`Aviso de entrega em formato desconhecido: ${job.id}`);
        job.ack();
        continue;
      }
      console.error(`Falha no aviso ${job.id} de ${batch.queue}`, toLoggableError(error));
      job.retry();
    }
  }
}
