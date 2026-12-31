import * as z from 'zod';

import { roleSchema } from './auth';
import { backupFailureSchema } from './backup';
import { mailRouteSchema } from './domain';
import { mailboxStatusSchema } from './managed-mailbox';
import { personStatusSchema } from './person';
import { retentionDaysSchema, retentionFolderSchema } from './retention';
import { sendProviderKindSchema } from './send-provider';
import { spamLevelSchema } from './spam';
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
  z.strictObject({ kind: z.literal('mailbox_created'), mailbox: z.string() }),
  z.strictObject({ kind: z.literal('mailbox_renamed'), mailbox: z.string(), name: z.string() }),
  z.strictObject({
    kind: z.literal('mailbox_status_changed'),
    mailbox: z.string(),
    status: mailboxStatusSchema,
  }),
  z.strictObject({
    kind: z.enum(['mailbox_deleted', 'mailbox_exported', 'mailbox_import_started']),
    mailbox: z.string(),
  }),
  z.strictObject({
    kind: z.enum(['mailbox_picture_changed', 'mailbox_picture_removed']),
    mailbox: z.string(),
  }),
  // Sem dizer o que o filtro procura nem quem foi bloqueado: quem administra não lê a caixa.
  z.strictObject({
    kind: z.enum(['filter_saved', 'filter_removed', 'sender_blocked', 'sender_unblocked']),
    mailbox: z.string(),
  }),
  z.strictObject({
    kind: z.literal('mailbox_spam_level_changed'),
    mailbox: z.string(),
    level: spamLevelSchema,
  }),
  z.strictObject({
    kind: z.literal('mailbox_retention_changed'),
    mailbox: z.string(),
    folder: retentionFolderSchema,
    days: retentionDaysSchema,
  }),
  z.strictObject({
    kind: z.enum(['address_added', 'address_removed']),
    address: z.string(),
    mailbox: z.string(),
  }),
  z.strictObject({
    kind: z.enum(['member_added', 'member_removed']),
    name: z.string(),
    mailbox: z.string(),
  }),
  z.strictObject({ kind: z.literal('delivery_retried'), recipient: z.string() }),
  z.strictObject({
    kind: z.literal('cloudflare_token_changed'),
    change: z.enum(['saved', 'removed']),
  }),
  // Os pedidos ao Cloudflare são gravados antes: ele pode mudar mesmo sem responder.
  z.strictObject({ kind: z.literal('receiving_requested'), host: z.string() }),
  /** `from`: para onde ia antes. Serve para voltar atrás. */
  z.strictObject({
    kind: z.literal('address_route_requested'),
    address: z.string(),
    from: mailRouteSchema,
  }),
  z.strictObject({
    kind: z.literal('catch_all_requested'),
    domain: z.string(),
    from: mailRouteSchema,
  }),
  z.strictObject({
    kind: z.literal('subaddressing_requested'),
    domain: z.string(),
    isOn: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('backup_requested') }),
  /** `startedAt`: de quando é a cópia. */
  z.strictObject({
    kind: z.enum(['backup_downloaded', 'backup_restored']),
    startedAt: z.int(),
  }),
  z.strictObject({ kind: z.literal('backup_failed'), failure: backupFailureSchema }),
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
