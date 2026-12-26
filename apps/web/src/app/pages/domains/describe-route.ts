import type { MailRoute } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';

/** Para onde vai o e-mail, em uma frase. */
export const describeRoute = (route: MailRoute, routes: Messages['domains']['routes']): string =>
  route.kind === 'worker' || route.kind === 'forward'
    ? routes[route.kind](route.name)
    : routes[route.kind];
