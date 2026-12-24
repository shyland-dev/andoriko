import { createApp } from './app';
import type { Env } from './env';
import { handleInboundBatch, receiveEmail } from './modules/inbound/inbound.service';

const app = createApp();

export default {
  fetch: (request, env, context) => app.fetch(request, env, context),
  email: (message, env) => receiveEmail(message, env),
  queue: (batch, env) => handleInboundBatch(batch, env),
} satisfies ExportedHandler<Env>;
