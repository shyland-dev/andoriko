import { setupCodeSchema } from '@andoriko/contracts';
import * as z from 'zod';

import type { Env } from './env';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function isSecureOrLocal(value: string): boolean {
  const url = URL.parse(value);
  if (url === null) return false;
  return (
    url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))
  );
}

const configSchema = z.object({
  /** Endereço público. Links enviados por e-mail usam este valor, nunca o cabeçalho `Host`. */
  APP_URL: z
    .string()
    .refine(isSecureOrLocal)
    .transform((value) => new URL(value).origin),
  /** Só é usado enquanto não existe nenhuma conta. Pode ser removido depois. */
  SETUP_CODE: setupCodeSchema.optional(),
});

export interface Config {
  appUrl: string;
  setupCode: string | undefined;
}

/** Falha com o nome das variáveis inválidas, sem os valores, que podem ser segredos. */
export function loadConfig(env: Env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Configuração inválida: ${names.join(', ')}`);
  }
  return { appUrl: result.data.APP_URL, setupCode: result.data.SETUP_CODE };
}
