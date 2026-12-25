import * as z from 'zod';

import { CloudflareError } from './cloudflare-api';

const ENDPOINT = 'https://cloudflare-dns.com/dns-query';
const TIMEOUT = 10_000;
const TYPES = { MX: 15, TXT: 16 } as const;
const NO_ERROR = 0;
const NO_SUCH_NAME = 3;

const answerSchema = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/**
 * Registros publicados, como o resto da internet os vê. Uma falha sobe: ela não quer dizer que o
 * registro não existe.
 */
async function resolve(name: string, type: keyof typeof TYPES): Promise<string[]> {
  try {
    const response = await fetch(`${ENDPOINT}?${new URLSearchParams({ name, type }).toString()}`, {
      headers: { Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const { Status, Answer = [] } = answerSchema.parse(await response.json());
    if (Status !== NO_ERROR && Status !== NO_SUCH_NAME) throw new Error('DNS');
    // A resposta traz também os CNAME do caminho.
    return Answer.filter((answer) => answer.type === TYPES[type]).map(({ data }) => data);
  } catch {
    throw new CloudflareError('unreachable');
  }
}

/** Servidores que recebem o e-mail do nome, sem a prioridade nem o ponto final. */
export async function resolveMx(name: string): Promise<string[]> {
  const records = await resolve(name, 'MX');
  return records.map((data) => (data.split(' ').at(-1) ?? '').replace(/\.$/, '').toLowerCase());
}

/** Um TXT longo vem em partes, cada uma entre aspas. */
export async function resolveTxt(name: string): Promise<string[]> {
  const records = await resolve(name, 'TXT');
  return records.map((data) => data.replace(/"\s+"/g, '').replace(/^"|"$/g, ''));
}
