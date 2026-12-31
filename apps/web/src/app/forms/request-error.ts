import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorSchema } from '@andoriko/contracts';

import type { Messages } from '../i18n/pt-br';

export interface RequestError {
  code: string;
  retryAfterMinutes: number;
}

export function readRequestError(error: unknown): RequestError {
  if (!(error instanceof HttpErrorResponse)) {
    return { code: readDeviceError(error), retryAfterMinutes: 0 };
  }
  const body = apiErrorSchema.safeParse(error.error);
  const retryAfter = Number(error.headers.get('Retry-After') ?? 0);
  return {
    code: body.success ? body.data.error.code : 'unknown',
    retryAfterMinutes: Math.max(1, Math.ceil(retryAfter / 60)),
  };
}

/** Erros que o navegador dá ao criar ou usar uma passkey. */
function readDeviceError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  switch (error.name) {
    case 'NotAllowedError':
    case 'AbortError':
      return 'passkey_not_confirmed';
    case 'InvalidStateError':
      return 'passkey_exists';
    default:
      return 'unknown';
  }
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
    case 'invalid_passkey':
      return messages.requestErrors.invalidPasskey;
    case 'passkey_exists':
      return messages.requestErrors.passkeyExists;
    case 'passkey_not_confirmed':
      return messages.requestErrors.passkeyNotConfirmed;
    case 'confirmation_required':
      return messages.requestErrors.confirmationRequired;
    case 'credential_refused':
      return messages.requestErrors.credentialRefused;
    case 'provider_unreachable':
      return messages.requestErrors.providerUnreachable;
    case 'email_taken':
      return messages.requestErrors.emailTaken;
    case 'token_refused':
      return messages.requestErrors.tokenRefused;
    case 'token_incomplete':
      return messages.requestErrors.tokenIncomplete;
    case 'token_without_domains':
      return messages.requestErrors.tokenWithoutDomains;
    case 'cloudflare_unreachable':
      return messages.requestErrors.cloudflareUnreachable;
    case 'change_rejected':
      return messages.requestErrors.changeRejected;
    case 'preview_outdated':
      return messages.requestErrors.previewOutdated;
    case 'local_address':
      return messages.requestErrors.localAddress;
    case 'email_not_sent':
      return messages.requestErrors.emailNotSent;
    case 'address_taken':
      return messages.requestErrors.addressTaken;
    case 'domain_unknown':
      return messages.requestErrors.domainUnknown;
    case 'limit_reached':
      return messages.requestErrors.limitReached;
    case 'mailbox_has_scheduled':
      return messages.requestErrors.mailboxHasScheduled;
    case 'invalid_picture':
    case 'picture_too_large':
      return messages.requestErrors.invalidPicture;
    case 'account_disabled':
      return messages.requestErrors.accountDisabled;
    case 'person_changed':
      return messages.requestErrors.personChanged;
    case 'role_required':
      return messages.requestErrors.roleRequired;
    case 'too_many_attempts':
      return messages.requestErrors.tooManyAttempts(error.retryAfterMinutes);
    default:
      return messages.requestErrors.unknown;
  }
}
