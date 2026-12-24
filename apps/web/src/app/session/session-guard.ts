import { inject } from '@angular/core';
import { RedirectCommand, Router, type CanActivateFn } from '@angular/router';
import type { SessionState } from '@andoriko/contracts';

import { Session } from './session';

type Status = SessionState['status'];

const START_PAGE: Record<Status, string> = {
  setup: '/setup',
  signed_out: '/login',
  signed_in: '/',
};

/** Deixa abrir a página só no estado certo e leva às demais para o início do estado atual. */
export function requireStatus(required: Status): CanActivateFn {
  return async () => {
    const session = inject(Session);
    const router = inject(Router);
    try {
      const { status } = await session.load();
      return status === required || router.parseUrl(START_PAGE[status]);
    } catch {
      // O endereço pedido continua na barra, para a nova tentativa voltar a ele.
      return new RedirectCommand(router.parseUrl('/unavailable'), { skipLocationChange: true });
    }
  };
}
