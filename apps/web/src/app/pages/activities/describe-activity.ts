import type { ActivityEvent } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';
import { PROVIDER_NAMES } from '../sending/provider-names';

export function describeActivity(
  event: ActivityEvent,
  { activities, people }: Messages,
): { icon: string; text: string } {
  switch (event.kind) {
    case 'sending_provider_changed': {
      const provider = PROVIDER_NAMES[event.provider];
      return { icon: 'send', text: activities.sendingProviderChanged(event.domain, provider) };
    }
    case 'cloudflare_token_changed':
      return { icon: 'globe', text: activities.cloudflareTokenChanged[event.change] };
    case 'receiving_requested':
      return { icon: 'globe', text: activities.receivingRequested(event.host) };
    case 'delivery_retried':
      return { icon: 'arrow-clockwise', text: activities.deliveryRetried(event.recipient) };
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
    case 'mailbox_status_changed':
      return {
        icon: event.status === 'active' ? 'mailbox' : 'trash',
        text: activities.mailboxStatusChanged[event.status](event.mailbox),
      };
    case 'mailbox_deleted':
      return { icon: 'trash', text: activities.mailboxDeleted(event.mailbox) };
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
