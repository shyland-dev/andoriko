import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorSchema } from '@andoriko/contracts';

import type { Messages } from '../i18n/pt-br';

export interface RequestError {
  code: string;
  retryAfterMinutes: number;
}

export function readRequestError(error: unknown): RequestError {
  if (!(error instanceof HttpErrorResponse)) return { code: 'unknown', retryAfterMinutes: 0 };
  const body = apiErrorSchema.safeParse(error.error);
  const retryAfter = Number(error.headers.get('Retry-After') ?? 0);
  return {
    code: body.success ? body.data.error.code : 'unknown',
    retryAfterMinutes: Math.max(1, Math.ceil(retryAfter / 60)),
  };
}

export function describeRequestError(error: RequestError, messages: Messages): string {
  switch (error.code) {
    case 'invalid_credentials':
      return messages.requestErrors.invalidCredentials;
    case 'invalid_setup_code':
      return messages.requestErrors.invalidSetupCode;
    case 'invalid_second_factor':
      return messages.requestErrors.invalidSecondFactor;
    case 'invalid_recovery_key':
      return messages.requestErrors.invalidRecoveryKey;
    case 'recent_sign_in_required':
      return messages.requestErrors.recentSignInRequired;
    case 'too_many_attempts':
      return messages.requestErrors.tooManyAttempts(error.retryAfterMinutes);
    default:
      return messages.requestErrors.unknown;
  }
}
