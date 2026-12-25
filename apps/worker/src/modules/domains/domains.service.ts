import {
  domainOf,
  type CloudflareTokenState,
  type DomainDiagnosis,
  type DomainList,
  type User,
} from '@andoriko/contracts';

import { loadConfig } from '../../config';
import { seal, unseal } from '../../crypto/seal';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { listSendingDomains } from '../outbound/sending-domains.repository';
import { CloudflareError, createCloudflareApi, type CloudflareApi } from './cloudflare-api';
import { diagnoseDomain, isInDomain } from './diagnose-domain';
import { findToken, listAddresses, saveToken } from './domains.repository';

const TOKEN_CONTEXT = 'cloudflare-token';

const FAILURES = {
  refused: () => new HttpError(422, 'token_refused', 'O Cloudflare recusou o token'),
  forbidden: () => new HttpError(422, 'token_incomplete', 'Falta uma permissão no token'),
  unreachable: () => new HttpError(422, 'cloudflare_unreachable', 'O Cloudflare não respondeu'),
};

/** Troca a falha do Cloudflare por uma que a tela sabe explicar. */
async function explainFailure<Result>(action: () => Promise<Result>): Promise<Result> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof CloudflareError) throw FAILURES[error.reason]();
    throw error;
  }
}

/** Confere o token no Cloudflare antes de guardar. O que não serve não substitui o atual. */
export async function connectToken(env: Env, actor: User, token: string): Promise<void> {
  await explainFailure(async () => {
    const api = createCloudflareApi(token);
    const [zone] = await api.listZones();
    if (zone === undefined) {
      throw new HttpError(422, 'token_without_domains', 'O token não alcança nenhum domínio');
    }
    await Promise.all([api.readRouting(zone.id), api.listRules(zone.id)]);
  });
  const { encryptionKey } = loadConfig(env);
  const sealed = await seal(new TextEncoder().encode(token), encryptionKey, TOKEN_CONTEXT);
  await saveToken(env.DB, actor, sealed);
}

async function openApi(env: Env): Promise<CloudflareApi | 'missing' | 'unreadable'> {
  const sealed = await findToken(env.DB);
  if (sealed === undefined) return 'missing';
  try {
    const token = await unseal(sealed, loadConfig(env).encryptionKey, TOKEN_CONTEXT);
    return createCloudflareApi(new TextDecoder().decode(token));
  } catch {
    console.error('O token do Cloudflare não abre com a chave atual');
    return 'unreadable';
  }
}

/** Os domínios que o token alcança e os que já têm endereço aqui. */
export async function listDomains(env: Env): Promise<DomainList> {
  const [api, addresses] = await Promise.all([openApi(env), listAddresses(env.DB)]);
  let token: CloudflareTokenState = 'active';
  let zones: Awaited<ReturnType<CloudflareApi['listZones']>> = [];
  if (typeof api === 'string') {
    token = api;
  } else {
    try {
      zones = await api.listZones();
    } catch (error) {
      if (!(error instanceof CloudflareError)) throw error;
      token = error.reason === 'unreachable' ? 'unreachable' : 'refused';
    }
  }
  const isReached = (address: string) => zones.some(({ name }) => isInDomain(address, name));
  const lost = addresses.filter((address) => !isReached(address)).map(domainOf);
  const domains: DomainList['domains'] = [
    ...zones.map(({ name, status }) => ({
      domain: name,
      status: status === 'active' ? ('active' as const) : ('inactive' as const),
      addresses: addresses.filter((address) => isInDomain(address, name)).length,
    })),
    ...[...new Set(lost)].map((domain) => ({
      domain,
      status: 'out_of_reach' as const,
      addresses: lost.filter((item) => item === domain).length,
    })),
  ];
  // Primeiro os que o Andoriko usa.
  const inUse = ({ addresses: total }: { addresses: number }) => Number(total > 0);
  return {
    token,
    domains: domains.toSorted(
      (first, second) =>
        inUse(second) - inUse(first) || first.domain.localeCompare(second.domain, 'en'),
    ),
  };
}

export async function diagnose(env: Env, domain: string): Promise<DomainDiagnosis> {
  const api = await openApi(env);
  if (api === 'missing') throw new HttpError(404, 'not_found', 'Não há token do Cloudflare');
  if (api === 'unreadable') throw FAILURES.refused();
  return explainFailure(async () => {
    const zone = (await api.listZones()).find(({ name }) => name === domain);
    if (zone === undefined) throw new HttpError(404, 'not_found', 'Domínio não encontrado');
    const [addresses, senders] = await Promise.all([
      listAddresses(env.DB),
      listSendingDomains(env.DB),
    ]);
    const providers = new Map(senders.map((item) => [item.domain, item.provider.kind]));
    const { workerName } = loadConfig(env);
    return diagnoseDomain(api, zone, { workerName, addresses, providers });
  });
}
