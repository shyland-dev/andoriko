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
  /** Nome do Worker no Cloudflare. Diz quais regras de e-mail são desta instalação. */
  WORKER_NAME: z.string().min(1).default('andoriko'),
  /** Só é usado enquanto não existe nenhuma conta. Pode ser removido depois. */
  SETUP_CODE: setupCodeSchema.optional(),
  /** 32 bytes em base64. Cifra o que precisa ser lido de volta, como o segredo do TOTP. */
  ENCRYPTION_KEY: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  /** Assina as notificações: chave pública, ponto e chave privada (P-256, em base64url). */
  PUSH_KEY: z
    .templateLiteral([z.string().regex(/^B[\w-]{86}$/), '.', z.string().regex(/^[\w-]{43}$/)])
    .transform((value) => {
      const [publicKey = '', privateKey = ''] = value.split('.');
      return { publicKey, privateKey };
    }),
});

export interface Config {
  appUrl: string;
  workerName: string;
  setupCode: string | undefined;
  encryptionKey: string;
  pushKey: { publicKey: string; privateKey: string };
}

/** Falha com o nome das variáveis inválidas, sem os valores, que podem ser segredos. */
export function loadConfig(env: Env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Configuração inválida: ${names.join(', ')}`);
  }
  const { APP_URL, WORKER_NAME, SETUP_CODE, ENCRYPTION_KEY, PUSH_KEY } = result.data;
  return {
    appUrl: APP_URL,
    workerName: WORKER_NAME,
    setupCode: SETUP_CODE,
    encryptionKey: ENCRYPTION_KEY,
    pushKey: PUSH_KEY,
  };
}
