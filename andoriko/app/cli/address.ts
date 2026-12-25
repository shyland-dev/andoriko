import { resolve4, resolve6 } from 'node:dns/promises';

import { CloudflareError } from './cloudflare.ts';

const API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT = 15_000;
/** O nome não existe, ou existe sem um endereço. */
const FREE = ['ENOTFOUND', 'ENODATA'];

export interface Api {
  accountId: string;
  token: string;
  fetch: typeof fetch;
}

/** O Wrangler não mostra estes dados. O token é o que o Cloudflare entrega ao build. */
async function read(api: Api, path: string): Promise<unknown> {
  const response = await api.fetch(`${API}/accounts/${api.accountId}/workers/${path}`, {
    headers: { Authorization: `Bearer ${api.token}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) {
    throw new CloudflareError(`${path}: HTTP ${response.status.toString()}`);
  }
  return ((await response.json()) as { result: unknown }).result;
}

/** Começo do endereço `workers.dev`, que é um por conta. */
export async function readSubdomain(api: Api): Promise<string> {
  const { subdomain } = (await read(api, 'subdomain')) as { subdomain?: string };
  if (!subdomain) throw new CloudflareError('workers.dev');
  return subdomain;
}

/** Worker que já atende no endereço, se houver. */
export async function findDomainOwner(api: Api, domain: string): Promise<string | undefined> {
  const domains = (await read(api, `domains?hostname=${domain}`)) as {
    hostname: string;
    service: string;
  }[];
  return domains.find(({ hostname }) => hostname === domain)?.service;
}

/** Algo já responde neste endereço. Uma falha do DNS interrompe: não prova que está livre. */
export async function hasRecords(domain: string): Promise<boolean> {
  const results = await Promise.allSettled([resolve4(domain), resolve6(domain)]);
  for (const result of results) {
    if (result.status === 'fulfilled') return true;
    if (!FREE.includes((result.reason as NodeJS.ErrnoException).code ?? '')) throw result.reason;
  }
  return false;
}
