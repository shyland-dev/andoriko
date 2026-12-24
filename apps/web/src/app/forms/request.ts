import { computed, inject, signal } from '@angular/core';

import { Identity } from '../account/identity';
import { I18n } from '../i18n/i18n';
import { describeRequestError, readRequestError, type RequestError } from './request-error';

export type RequestResult<T> = { ok: true; value: T } | { ok: false; error: RequestError };

async function attempt<T>(action: () => Promise<T>): Promise<RequestResult<T>> {
  try {
    return { ok: true, value: await action() };
  } catch (cause) {
    return { ok: false, error: readRequestError(cause) };
  }
}

/**
 * Acompanha um envio: ocupado, erro traduzido e resultado. Se a API pedir para confirmar a
 * identidade, abre o diálogo e repete a ação. Usar no início de um componente.
 */
export function injectRequest() {
  const messages = inject(I18n).messages;
  const identity = inject(Identity);
  const sending = signal(false);
  const failure = signal<RequestError | undefined>(undefined);

  return {
    sending: sending.asReadonly(),
    error: computed(() => {
      const current = failure();
      return current && describeRequestError(current, messages());
    }),
    async run<T>(action: () => Promise<T>): Promise<RequestResult<T>> {
      failure.set(undefined);
      sending.set(true);
      try {
        let result = await attempt(action);
        if (!result.ok && result.error.code === 'confirmation_required') {
          // Quem desiste de confirmar já sabe o motivo: não precisa de erro na tela.
          if (!(await identity.confirm())) return result;
          result = await attempt(action);
        }
        if (!result.ok) failure.set(result.error);
        return result;
      } finally {
        sending.set(false);
      }
    },
    clear(): void {
      failure.set(undefined);
    },
  };
}
