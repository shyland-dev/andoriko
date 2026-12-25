import type { ActivityEvent } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';
import { PROVIDER_NAMES } from '../sending/provider-names';

export function describeActivity(
  event: ActivityEvent,
  { activities }: Messages,
): { icon: string; text: string } {
  return {
    icon: 'send',
    text: activities.sendingProviderChanged(event.domain, PROVIDER_NAMES[event.provider]),
  };
}
