import { inject } from '@angular/core';
import { RedirectCommand, Router, type CanActivateFn } from '@angular/router';
import { hasRole, type Role, type SessionState } from '@andoriko/contracts';

import { Session } from './session';

type Status = SessionState['status'];

const START_PAGE: Record<Status, string> = {
  setup: '/setup',
  signed_out: '/login',
  signed_in: '/',
};

/**
 * Deixa abrir a página só no estado e com o papel certos. As demais pessoas vão para o início do
 * estado atual. Quem protege os dados é a API: aqui só se evita uma tela que falharia.
 */
export function requireStatus(required: Status, minimum: Role = 'member'): CanActivateFn {
  return async () => {
    const session = inject(Session);
    const router = inject(Router);
    try {
      const state = await session.load();
      const isAllowed = state.status !== 'signed_in' || hasRole(state.user, minimum);
      return (state.status === required && isAllowed) || router.parseUrl(START_PAGE[state.status]);
    } catch {
      // O endereço pedido continua na barra, para a nova tentativa voltar a ele.
      return new RedirectCommand(router.parseUrl('/unavailable'), { skipLocationChange: true });
    }
  };
}
