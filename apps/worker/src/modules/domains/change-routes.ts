import type { AddressRoute, MailRoute, RouteRequest, User } from '@andoriko/contracts';

import { loadConfig } from '../../config';
import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { CloudflareError } from './cloudflare-api';
import { findCatchAll, findRoute, isInDomain, routeOf, routingStateOf } from './diagnose-domain';
import { listAddresses, recordRequest } from './domains.repository';
import { openApi, previewOutdated, withZone } from './domains.service';

const isSame = (first: MailRoute, second: MailRoute) =>
  first.kind === second.kind &&
  ('name' in first ? first.name : '') === ('name' in second ? second.name : '');

/**
 * Leva um endereço ou a regra geral ao Andoriko, mesmo que hoje vá para outro sistema. Por isso só
 * age se o destino atual ainda é o que a pessoa viu ao escolher.
 */
export async function routeToAndoriko(
  env: Env,
  actor: User,
  domain: string,
  { address, from }: RouteRequest,
): Promise<void> {
  if (address !== null) {
    const isKnown = isInDomain(address, domain) && (await listAddresses(env.DB)).includes(address);
    if (!isKnown) throw new HttpError(404, 'not_found', 'Endereço não encontrado');
  }
  const { workerName } = loadConfig(env);
  await withZone(env, domain, async (api, zone) => {
    const rules = await api.listRules(zone.id);
    if (address === null) {
      const route = findCatchAll(rules, workerName);
      if (route.kind === 'andoriko') return;
      if (!isSame(route, from)) throw previewOutdated();
      await recordRequest(env.DB, actor, { kind: 'catch_all_requested', domain, from: route });
      await api.routeCatchAll(zone.id, workerName);
      return;
    }
    const { route, rule } = findRoute(rules, address, domain, workerName);
    if (route.kind === 'andoriko') return;
    if (!isSame(route, from)) throw previewOutdated();
    await recordRequest(env.DB, actor, { kind: 'address_route_requested', address, from: route });
    await api.routeAddress(zone.id, address, workerName, rule);
  });
}

/** `nome+etiqueta@` passa a seguir a regra de `nome@`, para o domínio inteiro. */
export async function changeSubaddressing(
  env: Env,
  actor: User,
  domain: string,
  isOn: boolean,
): Promise<void> {
  await withZone(env, domain, async (api, zone) => {
    const settings = await api.readRouting(zone.id);
    if ((settings.support_subaddress ?? false) === isOn) return;
    await recordRequest(env.DB, actor, { kind: 'subaddressing_requested', domain, isOn });
    await api.setSubaddressing(zone.id, isOn);
  });
}

/**
 * Cria a regra de um endereço que acabou de entrar em uma caixa. Só cria se hoje ele não vai a lugar
 * nenhum: tirar mensagens de outro sistema é uma escolha do dono. Uma falha não desfaz a inclusão.
 */
export async function routeNewAddress(
  env: Env,
  actor: User,
  address: string,
): Promise<AddressRoute> {
  try {
    const api = await openApi(env);
    if (typeof api === 'string') return 'unknown';
    const [zone] = (await api.listZones())
      .filter(({ name }) => isInDomain(address, name))
      .toSorted((first, second) => second.name.length - first.name.length);
    if (zone === undefined) return 'unknown';
    const [settings, rules] = await Promise.all([api.readRouting(zone.id), api.listRules(zone.id)]);
    const { workerName } = loadConfig(env);
    const { route, rule } = findRoute(rules, address, zone.name, workerName);
    if (route.kind !== 'andoriko') {
      const isFree = rule === undefined || routeOf(rule, workerName).kind === 'andoriko';
      if (route.kind !== 'none' || !isFree) return 'elsewhere';
      await recordRequest(env.DB, actor, { kind: 'address_route_requested', address, from: route });
      await api.routeAddress(zone.id, address, workerName, rule);
    }
    return routingStateOf(settings) === 'ready' ? 'ready' : 'receiving_off';
  } catch (error) {
    if (!(error instanceof CloudflareError)) {
      console.error('Falha ao criar a regra do endereço', toLoggableError(error));
    }
    return 'unknown';
  }
}
