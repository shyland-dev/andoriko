import { createApp } from './app';
import type { Env } from './env';
import { handleInboundBatch, receiveEmail } from './modules/inbound/inbound.service';
import { recoverDeliveries } from './modules/inbound/recover-deliveries';

export { LiveUpdates } from './modules/live/live-updates';

const app = createApp();

export default {
  fetch: (request, env, context) => app.fetch(request, env, context),
  email: (message, env) => receiveEmail(message, env),
  queue: (batch, env) => handleInboundBatch(batch, env),
  scheduled: (controller, env) => recoverDeliveries(env, controller.scheduledTime),
} satisfies ExportedHandler<Env>;
