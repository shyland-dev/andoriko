import { createApp } from './app';
import { toLoggableError } from './db/loggable-error';
import type { Env } from './env';
import { handleBackupBatch } from './modules/backup/backup.service';
import { maintainBackups } from './modules/backup/maintain-backups';
import { isRestoring } from './modules/backup/restore.service';
import { handleInboundBatch, receiveEmail } from './modules/inbound/inbound.service';
import { recoverDeliveries } from './modules/inbound/recover-deliveries';
import { removeExpiredMailboxes } from './modules/mailboxes/remove-expired-mailboxes';
import { handleDeliveryBatch } from './modules/outbound/delivery.service';
import { handleOutboundBatch } from './modules/outbound/outbound.service';
import { recoverOutbox } from './modules/outbound/recover-outbox';
import { removeExpiredPeople } from './modules/people/people.service';
import { removeExpiredMessages } from './modules/retention/remove-expired-messages';
import { removeUnusedFiles } from './modules/shared-files/shared-files.service';

export { LiveUpdates } from './modules/live/live-updates';

const app = createApp();

/** O começo do nome da fila é o da instalação. */
const HANDLERS = {
  '-outbound': handleOutboundBatch,
  '-outbound-events': handleDeliveryBatch,
  '-backup': handleBackupBatch,
};

function handleBatch(batch: MessageBatch, env: Env): Promise<void> {
  const [, handle = handleInboundBatch] =
    Object.entries(HANDLERS).find(([suffix]) => batch.queue.endsWith(suffix)) ?? [];
  return handle(batch, env);
}

/** Uma tarefa que falha não impede as outras. */
async function recover(env: Env, now: number): Promise<void> {
  if (await isRestoring(env, now)) return;
  const results = await Promise.allSettled([
    recoverDeliveries(env, now),
    recoverOutbox(env, now),
    removeUnusedFiles(env, now),
    removeExpiredPeople(env, now),
    removeExpiredMailboxes(env, now),
    removeExpiredMessages(env, now),
    maintainBackups(env, now),
  ]);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure !== undefined) throw toLoggableError(failure.reason);
}

export default {
  fetch: (request, env, context) => app.fetch(request, env, context),
  email: (message, env) => receiveEmail(message, env),
  queue: (batch, env) => handleBatch(batch, env),
  scheduled: (controller, env) => recover(env, controller.scheduledTime),
} satisfies ExportedHandler<Env>;
