import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';

import { readRequestError } from '../forms/request-error';
import { RELOAD_AT } from './session';

/** Sessão encerrada em outro dispositivo: recarrega na entrada, sem deixar dados na tela. */
export const leaveWhenSessionEnds: HttpInterceptorFn = (request, next) => {
  const reloadAt = inject(RELOAD_AT);
  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        if (!(error instanceof HttpErrorResponse)) return;
        if (readRequestError(error).code === 'not_signed_in') reloadAt('/login');
      },
    }),
  );
};
