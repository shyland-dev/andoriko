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
  }
}
