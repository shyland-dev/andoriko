import { Hono } from 'hono';

import { loadConfig, type Config } from './config';
import type { Env } from './env';
import { handleError, handleNotFound } from './http/errors';
import { requireSameOrigin } from './http/same-origin';
import { activityRoutes } from './modules/audit/audit.routes';
import { accountRoutes, confirmationRoutes } from './modules/auth/account.routes';
import { recoveryRoutes, sessionRoutes, setupRoutes } from './modules/auth/auth.routes';
import {
  passwordResetRoutes,
  recoveryEmailConfirmationRoutes,
  recoveryEmailRoutes,
} from './modules/auth/email-links.routes';
import { passkeyRoutes, passkeySessionRoutes } from './modules/auth/passkey.routes';
import { securityRoutes } from './modules/auth/security.routes';
import { backupRoutes } from './modules/backup/backup.routes';
import { restoreRoutes } from './modules/backup/restore.routes';
import { draftRoutes } from './modules/drafts/drafts.routes';
import { healthRoutes } from './modules/health/health.routes';
import { liveRoutes } from './modules/live/live.routes';
import { managedMailboxRoutes } from './modules/mailboxes/managed-mailboxes.routes';
import { mailboxRoutes } from './modules/mailboxes/mailboxes.routes';
import { correspondentRoutes } from './modules/messages/correspondents.routes';
import { messageRoutes, threadRoutes } from './modules/messages/messages.routes';
import { outboxRoutes } from './modules/outbound/outbound.routes';
import { cloudflareTokenRoutes, domainRoutes } from './modules/domains/domains.routes';
import { sendingDomainRoutes } from './modules/outbound/sending-domains.routes';
import { invitationRoutes } from './modules/people/invitation.routes';
import { accountPictureRoutes, pictureRoutes } from './modules/pictures/pictures.routes';
import { overviewRoutes } from './modules/overview/overview.routes';
import { peopleRoutes } from './modules/people/people.routes';
import { pushRoutes } from './modules/push/push.routes';
import { sharedFileRoutes } from './modules/shared-files/shared-files.routes';
import { versionRoutes } from './modules/version/version.routes';

export interface AppEnv {
  Bindings: Env;
  Variables: { config: Config };
}

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('/api/*', async (context, next) => {
    context.set('config', loadConfig(context.env));
    context.header('Cache-Control', 'no-store');
    await next();
  });
  app.route('/api/shared-files', sharedFileRoutes);
  app.use('/api/*', requireSameOrigin);
  app.route('/api/account', accountRoutes);
  app.route('/api/account/confirmation', confirmationRoutes);
  app.route('/api/account/passkeys', passkeyRoutes);
  app.route('/api/account/picture', accountPictureRoutes);
  app.route('/api/account/recovery-email', recoveryEmailRoutes);
  app.route('/api/account', securityRoutes);
  app.route('/api/activities', activityRoutes);
  app.route('/api/backups', backupRoutes);
  app.route('/api/correspondents', correspondentRoutes);
  app.route('/api/drafts', draftRoutes);
  app.route('/api/health', healthRoutes);
  app.route('/api/invitation', invitationRoutes);
  app.route('/api/live', liveRoutes);
  app.route('/api/mailboxes', mailboxRoutes);
  app.route('/api/managed-mailboxes', managedMailboxRoutes);
  app.route('/api/messages', messageRoutes);
  app.route('/api/outbox', outboxRoutes);
  app.route('/api/password-reset', passwordResetRoutes);
  app.route('/api/people', peopleRoutes);
  app.route('/api/pictures', pictureRoutes);
  app.route('/api/push', pushRoutes);
  app.route('/api/recovery', recoveryRoutes);
  app.route('/api/recovery-email/confirm', recoveryEmailConfirmationRoutes);
  app.route('/api/cloudflare-token', cloudflareTokenRoutes);
  app.route('/api/domains', domainRoutes);
  app.route('/api/overview', overviewRoutes);
  app.route('/api/restore', restoreRoutes);
  app.route('/api/sending-domains', sendingDomainRoutes);
  app.route('/api/session', sessionRoutes);
  app.route('/api/session/passkey', passkeySessionRoutes);
  app.route('/api/setup', setupRoutes);
  app.route('/api/threads', threadRoutes);
  app.route('/api/version', versionRoutes);

  app.notFound(handleNotFound);
  app.onError(handleError);
  return app;
}
