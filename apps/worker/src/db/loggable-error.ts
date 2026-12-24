import { DrizzleQueryError } from 'drizzle-orm';

/**
 * O erro do Drizzle traz os valores da consulta, como endereços e hashes, que não podem ir para o
 * log. A causa é o erro do D1, que diz o que falhou sem eles.
 */
export function toLoggableError(error: unknown): unknown {
  return error instanceof DrizzleQueryError
    ? (error.cause ?? new Error('Falha na consulta ao banco'))
    : error;
}
