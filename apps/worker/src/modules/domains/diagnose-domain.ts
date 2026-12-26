import {
  domainOf,
  type DomainDiagnosis,
  type MailHost,
  type MailRoute,
  type SendProviderKind,
} from '@andoriko/contracts';

import type { CloudflareApi, RoutingRule, RoutingSettings, Zone } from './cloudflare-api';
import { resolveMx, resolveTxt } from './public-dns';

export const CLOUDFLARE_MX = '.mx.cloudflare.net';
/** Onde o Email Sending publica os registros dele. */
const BOUNCE_HOST = 'cf-bounce';

/** O endereço é do domínio ou de um subdomínio dele. */
export const isInDomain = (address: string, domain: string): boolean =>
  domainOf(address) === domain || domainOf(address).endsWith(`.${domain}`);

/** Registros destravados continuam valendo: só deixam de ser protegidos contra edição. */
const WORKING: readonly string[] = ['ready', 'unlocked'];

export function routingStateOf({
  enabled,
  status = 'ready',
}: RoutingSettings): DomainDiagnosis['routing'] {
  if (!enabled) return 'disabled';
  return WORKING.includes(status) ? 'ready' : 'misconfigured';
}

export function routeOf(rule: RoutingRule | undefined, workerName: string): MailRoute {
  const action = rule?.actions[0];
  if (action === undefined) return { kind: 'none' };
  const name = action.value?.join(', ') ?? '';
  if (action.type === 'worker') {
    return name === workerName ? { kind: 'andoriko' } : { kind: 'worker', name };
  }
  return action.type === 'forward' ? { kind: 'forward', name } : { kind: 'drop' };
}

const matches = (rule: RoutingRule, address: string) =>
  rule.matchers.some(({ type, value }) => type === 'literal' && value?.toLowerCase() === address);

const isCatchAll = (rule: RoutingRule) => rule.matchers.some(({ type }) => type === 'all');

export const findCatchAll = (rules: readonly RoutingRule[], workerName: string): MailRoute =>
  routeOf(
    rules.find((rule) => isCatchAll(rule) && rule.enabled),
    workerName,
  );

/** Para onde vai o e-mail de um endereço, e a regra dele. */
export function findRoute(
  rules: readonly RoutingRule[],
  address: string,
  domain: string,
  workerName: string,
): { route: MailRoute; isCatchAll: boolean; rule: RoutingRule | undefined } {
  const own = rules
    .filter((rule) => matches(rule, address))
    .toSorted((first, second) => first.priority - second.priority);
  // Uma regra desligada não vale: a mensagem segue para o catch-all.
  const active = own.find(({ enabled }) => enabled);
  // O catch-all só vale para o próprio domínio, e não para os subdomínios.
  const fallsThrough = active === undefined && domainOf(address) === domain;
  return {
    route: fallsThrough ? findCatchAll(rules, workerName) : routeOf(active, workerName),
    isCatchAll: fallsThrough,
    rule: active ?? own[0],
  };
}

async function readDmarc(host: string, domain: string): Promise<MailHost['dmarc']> {
  for (const name of new Set([host, domain])) {
    const records = await resolveTxt(`_dmarc.${name}`);
    const record = records.find((text) => /^v=DMARC1\b/i.test(text));
    if (record === undefined) continue;
    const tag = (key: string) =>
      new RegExp(`;\\s*${key}\\s*=\\s*(none|quarantine|reject)\\b`, 'i').exec(record)?.[1];
    // O subdomínio sem registro próprio segue a política que o domínio deu a eles.
    const policy = (name === host ? undefined : tag('sp')) ?? tag('p');
    return (policy?.toLowerCase() ?? 'none') as MailHost['dmarc'];
  }
  return 'missing';
}

/** Os três registros que o Cloudflare confere para enviar pelo domínio. */
async function hasSendingRecords(host: string): Promise<boolean> {
  const bounce = `${BOUNCE_HOST}.${host}`;
  const [servers, texts, keys] = await Promise.all([
    resolveMx(bounce),
    resolveTxt(bounce),
    resolveTxt(`${BOUNCE_HOST}._domainkey.${host}`),
  ]);
  return (
    servers.some((server) => server.endsWith(CLOUDFLARE_MX)) &&
    texts.some((text) => /^v=spf1\b.*_spf\.mx\.cloudflare\.net/i.test(text)) &&
    keys.some((text) => /\bp=[\w+/]/.test(text))
  );
}

async function diagnoseHost(
  host: string,
  domain: string,
  provider: SendProviderKind,
): Promise<MailHost> {
  const [servers, canSend, dmarc] = await Promise.all([
    resolveMx(host),
    provider === 'cloudflare' ? hasSendingRecords(host) : null,
    readDmarc(host, domain),
  ]);
  const receives = servers.length > 0 && servers.every((server) => server.endsWith(CLOUDFLARE_MX));
  return { host, receives, provider, canSend, dmarc };
}

/** Compara o que o Andoriko espera com o que está no Cloudflare e no DNS. Só lê. */
export async function diagnoseDomain(
  api: CloudflareApi,
  zone: Zone,
  known: {
    workerName: string;
    addresses: readonly string[];
    providers: ReadonlyMap<string, SendProviderKind>;
  },
): Promise<DomainDiagnosis> {
  const domain = zone.name;
  const addresses = known.addresses.filter((address) => isInDomain(address, domain));
  const hosts = [...new Set([domain, ...addresses.map(domainOf)])];
  const [routing, allRules, ...diagnosedHosts] = await Promise.all([
    api.readRouting(zone.id),
    api.listRules(zone.id),
    ...hosts.map((host) => diagnoseHost(host, domain, known.providers.get(host) ?? 'cloudflare')),
  ]);
  const rules = allRules.filter((rule) => !isCatchAll(rule));
  return {
    domain,
    isActive: zone.status === 'active',
    routing: routingStateOf(routing),
    subaddressing: routing.support_subaddress ?? false,
    catchAll: findCatchAll(allRules, known.workerName),
    rules: rules.length,
    addresses: addresses.map((address) => {
      const found = findRoute(allRules, address, domain, known.workerName);
      return { address, route: found.route, isCatchAll: found.isCatchAll };
    }),
    unknownAddresses: rules
      .filter((rule) => rule.enabled && routeOf(rule, known.workerName).kind === 'andoriko')
      .toSorted((first, second) => first.priority - second.priority)
      .flatMap(({ matchers }) => matchers.flatMap(({ value }) => value?.toLowerCase() ?? []))
      .filter((address) => !known.addresses.includes(address)),
    hosts: diagnosedHosts,
  };
}
