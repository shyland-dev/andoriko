import {
  domainOf,
  type CloudflareTokenState,
  type DomainDiagnosis,
  type DomainList,
  type ReceivingPlan,
  type ReceivingRequest,
  type User,
} from '@andoriko/contracts';

import { loadConfig } from '../../config';
import { seal, unseal } from '../../crypto/seal';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { listSendingDomains } from '../outbound/sending-domains.repository';
import {
  CloudflareError,
  createCloudflareApi,
  type CloudflareApi,
  type Zone,
} from './cloudflare-api';
import { diagnoseDomain, isInDomain } from './diagnose-domain';
import { findToken, listAddresses, recordRequest, saveToken } from './domains.repository';
import { planReceiving } from './plan-receiving';

const TOKEN_CONTEXT = 'cloudflare-token';

const FAILURES = {
  refused: () => new HttpError(422, 'token_refused', 'O Cloudflare recusou o token'),
  forbidden: () => new HttpError(422, 'token_incomplete', 'Falta uma permissão no token'),
  unreachable: () => new HttpError(422, 'cloudflare_unreachable', 'O Cloudflare não respondeu'),
  rejected: () => new HttpError(422, 'change_rejected', 'O Cloudflare não aceitou a mudança'),
};

export const previewOutdated = () =>
  new HttpError(409, 'preview_outdated', 'O que vai mudar não é mais o que foi mostrado');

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

export async function openApi(env: Env): Promise<CloudflareApi | 'missing' | 'unreadable'> {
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

/** Abre o Cloudflare em um domínio que o token alcança. */
export async function withZone<Result>(
  env: Env,
  domain: string,
  action: (api: CloudflareApi, zone: Zone) => Promise<Result>,
): Promise<Result> {
  const api = await openApi(env);
  if (api === 'missing') throw new HttpError(404, 'not_found', 'Não há token do Cloudflare');
  if (api === 'unreadable') throw FAILURES.refused();
  return explainFailure(async () => {
    const zone = (await api.listZones()).find(({ name }) => name === domain);
    if (zone === undefined) throw new HttpError(404, 'not_found', 'Domínio não encontrado');
    return action(api, zone);
  });
}

export function diagnose(env: Env, domain: string): Promise<DomainDiagnosis> {
  return withZone(env, domain, async (api, zone) => {
    const [addresses, senders] = await Promise.all([
      listAddresses(env.DB),
      listSendingDomains(env.DB),
    ]);
    const providers = new Map(senders.map((item) => [item.domain, item.provider.kind]));
    const { workerName } = loadConfig(env);
    return diagnoseDomain(api, zone, { workerName, addresses, providers });
  });
}

/** Só o próprio domínio ou um subdomínio que já tem endereço aqui. */
async function requireHost(env: Env, domain: string, host: string): Promise<void> {
  if (host === domain) return;
  const addresses = await listAddresses(env.DB);
  const isUsed = addresses.some(
    (address) => domainOf(address) === host && isInDomain(address, domain),
  );
  if (!isUsed) throw new HttpError(404, 'not_found', 'Domínio não encontrado');
}

export async function previewReceiving(
  env: Env,
  domain: string,
  host: string,
): Promise<ReceivingPlan> {
  await requireHost(env, domain, host);
  return withZone(env, domain, (api, zone) => planReceiving(api, zone, host));
}

/**
 * Liga o recebimento se o que vai mudar ainda é o que a pessoa viu. Depois de uma falha, repetir
 * parte do que o Cloudflare já tem.
 */
export async function connectReceiving(
  env: Env,
  actor: User,
  domain: string,
  { host, version }: ReceivingRequest,
): Promise<void> {
  await requireHost(env, domain, host);
  await withZone(env, domain, async (api, zone) => {
    const plan = await planReceiving(api, zone, host);
    if (plan.isReady) return;
    if (plan.version !== version || plan.blockers.length > 0) throw previewOutdated();
    await recordRequest(env.DB, actor, { kind: 'receiving_requested', host });
    await api.enableRouting(zone.id, host === zone.name ? undefined : host);
  });
}
