import type { ApiError } from '@andoriko/contracts';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import { toLoggableError } from '../db/loggable-error';

/** Erro esperado, que pode ser mostrado a quem chamou a API. */
export class HttpError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function toBody(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export function handleNotFound(context: Context): Response {
  return context.json(toBody('not_found', 'Recurso não encontrado'), 404);
}

/** O detalhe de um erro inesperado fica só no log. */
export function handleError(error: Error, context: Context): Response {
  if (error instanceof HttpError) {
    return context.json(toBody(error.code, error.message), error.status);
  }
  console.error('Erro inesperado', toLoggableError(error));
  return context.json(toBody('internal_error', 'Erro interno'), 500);
}
