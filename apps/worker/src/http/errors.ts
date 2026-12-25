import type { ApiError } from '@andoriko/contracts';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import { toLoggableError } from '../db/loggable-error';

/** O que vai no erro além do código e da mensagem. */
type ErrorDetails = Omit<ApiError['error'], 'code' | 'message'>;

/** Erro esperado, que pode ser mostrado a quem chamou a API. */
export class HttpError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;
  readonly details: ErrorDetails;

  constructor(
    status: ContentfulStatusCode,
    code: string,
    message: string,
    details: ErrorDetails = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function toBody(code: string, message: string, details: ErrorDetails = {}): ApiError {
  return { error: { code, message, ...details } };
}

export function handleNotFound(context: Context): Response {
  return context.json(toBody('not_found', 'Recurso não encontrado'), 404);
}

/** O detalhe de um erro inesperado fica só no log. */
export function handleError(error: Error, context: Context): Response {
  if (error instanceof HttpError) {
    return context.json(toBody(error.code, error.message, error.details), error.status);
  }
  console.error('Erro inesperado', toLoggableError(error));
  return context.json(toBody('internal_error', 'Erro interno'), 500);
}
