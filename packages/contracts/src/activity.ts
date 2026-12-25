import * as z from 'zod';

import { roleSchema } from './auth';
import { personStatusSchema } from './person';
import { sendProviderKindSchema } from './send-provider';
import './zod-config';

/** UUID v7: a ordem do id é a ordem do que aconteceu. */
export const activityIdSchema = z.uuid({ version: 'v7' }).brand<'ActivityId'>();
export type ActivityId = z.infer<typeof activityIdSchema>;

/**
 * O que foi feito, sem assunto nem corpo de mensagem. O registro guarda este formato: um tipo já
 * publicado não muda nem sai, só entram novos.
 */
export const activityEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sending_provider_changed'),
    domain: z.string(),
    provider: sendProviderKindSchema,
  }),
  z.strictObject({ kind: z.literal('person_invited'), name: z.string(), role: roleSchema }),
  z.strictObject({ kind: z.literal('invite_cancelled'), name: z.string() }),
  z.strictObject({ kind: z.literal('person_joined'), role: roleSchema }),
  z.strictObject({ kind: z.literal('person_role_changed'), name: z.string(), role: roleSchema }),
  z.strictObject({
    kind: z.literal('person_status_changed'),
    name: z.string(),
    status: personStatusSchema,
  }),
  z.strictObject({ kind: z.literal('person_deleted'), name: z.string() }),
]);
export type ActivityEvent = z.infer<typeof activityEventSchema>;

export const activitySchema = z.strictObject({
  id: activityIdSchema,
  occurredAt: z.int(),
  /** Nome da pessoa quando agiu. Continua legível se ela mudar de nome ou for excluída. */
  actorName: z.string(),
  event: activityEventSchema,
});
export type Activity = z.infer<typeof activitySchema>;

/** `GET /api/activities?cursor=`: das mais novas para as mais antigas. */
export const activityListQuerySchema = z.strictObject({ cursor: activityIdSchema.optional() });
export const activityPageSchema = z.strictObject({
  activities: z.array(activitySchema),
  nextCursor: activityIdSchema.nullable(),
});
export type ActivityPage = z.infer<typeof activityPageSchema>;
