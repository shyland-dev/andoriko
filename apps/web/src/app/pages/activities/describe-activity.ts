import type { ActivityEvent, MailRoute } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';
import { describeRoute } from '../domains/describe-route';
import { PROVIDER_NAMES } from '../sending/provider-names';

export function describeActivity(
  event: ActivityEvent,
  { activities, domains, people, spamSettings }: Messages,
  locale: string,
): { icon: string; text: string } {
  const today = ({ from }: { from: MailRoute }) => describeRoute(from, domains.routes);
  const day = (time: number) =>
    new Date(time).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  switch (event.kind) {
    case 'sending_provider_changed': {
      const provider = PROVIDER_NAMES[event.provider];
      return { icon: 'send', text: activities.sendingProviderChanged(event.domain, provider) };
    }
    case 'cloudflare_token_changed':
      return { icon: 'globe', text: activities.cloudflareTokenChanged[event.change] };
    case 'receiving_requested':
      return { icon: 'globe', text: activities.receivingRequested(event.host) };
    case 'address_route_requested':
      return { icon: 'globe', text: activities.addressRouteRequested(event.address, today(event)) };
    case 'catch_all_requested':
      return { icon: 'globe', text: activities.catchAllRequested(event.domain, today(event)) };
    case 'subaddressing_requested':
      return {
        icon: 'globe',
        text: activities.subaddressingRequested[event.isOn ? 'on' : 'off'](event.domain),
      };
    case 'delivery_retried':
      return { icon: 'arrow-clockwise', text: activities.deliveryRetried(event.recipient) };
    case 'backup_requested':
      return { icon: 'database-check', text: activities.backupRequested };
    case 'backup_downloaded':
      return { icon: 'download', text: activities.backupDownloaded(day(event.startedAt)) };
    case 'backup_restored':
      return { icon: 'database-check', text: activities.backupRestored(day(event.startedAt)) };
    case 'backup_failed':
      return { icon: 'exclamation-triangle', text: activities.backupFailed[event.failure] };
    case 'person_invited':
      return {
        icon: 'person-plus',
        text: activities.personInvited(event.name, people.roles[event.role]),
      };
    case 'invite_cancelled':
      return { icon: 'person-x', text: activities.inviteCancelled(event.name) };
    case 'person_joined':
      return { icon: 'person-check', text: activities.personJoined(people.roles[event.role]) };
    case 'person_role_changed':
      return {
        icon: 'person-gear',
        text: activities.personRoleChanged(event.name, people.roles[event.role]),
      };
    case 'person_status_changed':
      return {
        icon: event.status === 'active' ? 'person-check' : 'person-x',
        text: activities.personStatusChanged[event.status](event.name),
      };
    case 'person_deleted':
      return { icon: 'trash', text: activities.personDeleted(event.name) };
    case 'mailbox_created':
      return { icon: 'mailbox', text: activities.mailboxCreated(event.mailbox) };
    case 'mailbox_renamed':
      return { icon: 'mailbox', text: activities.mailboxRenamed(event.mailbox, event.name) };
    case 'mailbox_picture_changed':
      return { icon: 'camera', text: activities.mailboxPictureChanged(event.mailbox) };
    case 'mailbox_picture_removed':
      return { icon: 'camera', text: activities.mailboxPictureRemoved(event.mailbox) };
    case 'mailbox_status_changed':
      return {
        icon: event.status === 'active' ? 'mailbox' : 'trash',
        text: activities.mailboxStatusChanged[event.status](event.mailbox),
      };
    case 'mailbox_deleted':
      return { icon: 'trash', text: activities.mailboxDeleted(event.mailbox) };
    case 'mailbox_exported':
      return { icon: 'download', text: activities.mailboxExported(event.mailbox) };
    case 'mailbox_import_started':
      return { icon: 'upload', text: activities.mailboxImportStarted(event.mailbox) };
    case 'filter_saved':
      return { icon: 'funnel', text: activities.filterSaved(event.mailbox) };
    case 'filter_removed':
      return { icon: 'funnel', text: activities.filterRemoved(event.mailbox) };
    case 'sender_blocked':
      return { icon: 'person-x', text: activities.senderBlocked(event.mailbox) };
    case 'sender_unblocked':
      return { icon: 'person-check', text: activities.senderUnblocked(event.mailbox) };
    case 'mailbox_spam_level_changed': {
      const level = spamSettings.levels[event.level];
      return {
        icon: 'exclamation-octagon',
        text: activities.mailboxSpamLevelChanged(event.mailbox, level),
      };
    }
    case 'mailbox_retention_changed':
      return {
        icon: 'hourglass-split',
        text: activities.mailboxRetentionChanged[event.folder](event.mailbox, event.days),
      };
    case 'address_added':
      return { icon: 'envelope', text: activities.addressAdded(event.address, event.mailbox) };
    case 'address_removed':
      return { icon: 'envelope', text: activities.addressRemoved(event.address, event.mailbox) };
    case 'member_added':
      return { icon: 'person-check', text: activities.memberAdded(event.name, event.mailbox) };
    case 'member_removed':
      return { icon: 'person-x', text: activities.memberRemoved(event.name, event.mailbox) };
  }
}
