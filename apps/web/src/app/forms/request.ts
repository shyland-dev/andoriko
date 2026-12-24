import { computed, inject, signal } from '@angular/core';

import { I18n } from '../i18n/i18n';
import { describeRequestError, readRequestError, type RequestError } from './request-error';

export type RequestResult<T> = { ok: true; value: T } | { ok: false; error: RequestError };

/** Acompanha um envio: ocupado, erro traduzido e resultado. Usar no início de um componente. */
export function injectRequest() {
  const messages = inject(I18n).messages;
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
        return { ok: true, value: await action() };
      } catch (cause) {
        const error = readRequestError(cause);
        failure.set(error);
        return { ok: false, error };
      } finally {
        sending.set(false);
      }
    },
    clear(): void {
      failure.set(undefined);
    },
  };
}
