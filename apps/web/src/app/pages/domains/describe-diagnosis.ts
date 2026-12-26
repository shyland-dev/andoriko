import { MAX_ROUTING_RULES, type DomainDiagnosis, type MailRoute } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';
import { PROVIDER_NAMES } from '../sending/provider-names';
import { describeRoute } from './describe-route';

/** `problem`: algo não funciona. `warning`: funciona, mas merece atenção. */
export type CheckLevel = 'ok' | 'info' | 'warning' | 'problem';

export interface Check {
  id: string;
  level: CheckLevel;
  title: string;
  /** O que é e o que resolve. */
  detail: string;
  repair?: Repair;
}

/** O que a pessoa pode fazer sem sair da tela. */
export type Repair =
  | { kind: 'connect'; host: string }
  /** `address` vazio é a regra geral. `today` é para onde vai hoje, por extenso. */
  | { kind: 'route'; address: string | null; from: MailRoute; today: string }
  | { kind: 'subaddressing'; isOn: boolean };

/** A partir daqui, vale trocar as regras pelo catch-all. */
const MANY_RULES = MAX_ROUTING_RULES * 0.9;

const LEVELS: readonly CheckLevel[] = ['problem', 'warning', 'info', 'ok'];

/** Transforma o diagnóstico em itens para ler, com o que precisa de atenção primeiro. */
export function describeDiagnosis(diagnosis: DomainDiagnosis, messages: Messages): Check[] {
  const { domain, routing, catchAll, rules, unknownAddresses } = diagnosis;
  const { checks, routes } = messages.domains;
  const describe = (route: MailRoute) => describeRoute(route, routes);
  const items: Check[] = [];
  const add = (id: string, level: CheckLevel, title: string, detail: string, repair?: Repair) => {
    items.push({ id, level, title, detail, ...(repair && { repair }) });
  };

  if (!diagnosis.isActive) add('zone', 'problem', checks.zone.title, checks.zone.detail);
  add(
    'routing',
    routing === 'ready' ? 'ok' : 'problem',
    checks.routing.title,
    checks.routing[routing],
    routing !== 'ready' && diagnosis.isActive ? { kind: 'connect', host: domain } : undefined,
  );
  for (const { host, receives, provider, canSend, dmarc } of diagnosis.hosts) {
    const mx = receives ? checks.mx.ok : checks.mx.elsewhere;
    add(
      `mx:${host}`,
      receives ? 'ok' : 'problem',
      checks.mx.title(host),
      mx,
      !receives && routing === 'ready' ? { kind: 'connect', host } : undefined,
    );
    add(
      `sending:${host}`,
      canSend === null ? 'info' : canSend ? 'ok' : 'warning',
      checks.sending.title(host),
      canSend === null
        ? checks.sending.other(PROVIDER_NAMES[provider])
        : canSend
          ? checks.sending.ok
          : checks.sending.off(host),
    );
    const isStrict = dmarc === 'quarantine' || dmarc === 'reject';
    add(
      `dmarc:${host}`,
      isStrict ? 'ok' : 'warning',
      checks.dmarc.title(host),
      checks.dmarc[dmarc],
    );
  }
  for (const { address, route, isCatchAll } of diagnosis.addresses) {
    const isOurs = route.kind === 'andoriko';
    const detail = isOurs
      ? isCatchAll
        ? checks.address.viaCatchAll
        : checks.address.ok
      : route.kind === 'none'
        ? checks.address.noRule
        : checks.address.diverted(describe(route), isCatchAll);
    add(
      `address:${address}`,
      isOurs ? 'ok' : 'problem',
      address,
      detail,
      isOurs ? undefined : { kind: 'route', address, from: route, today: describe(route) },
    );
  }
  for (const address of unknownAddresses) {
    add(`unknown:${address}`, 'warning', address, checks.unknownAddress);
  }
  add(
    'catch-all',
    'info',
    checks.catchAll,
    describe(catchAll),
    catchAll.kind === 'andoriko'
      ? undefined
      : { kind: 'route', address: null, from: catchAll, today: describe(catchAll) },
  );
  add(
    'subaddressing',
    'info',
    checks.subaddressing.title(domain),
    diagnosis.subaddressing ? checks.subaddressing.on : checks.subaddressing.off,
    { kind: 'subaddressing', isOn: !diagnosis.subaddressing },
  );
  add(
    'rules',
    rules >= MANY_RULES ? 'warning' : 'info',
    checks.rules.title,
    rules >= MANY_RULES
      ? checks.rules.many(rules, MAX_ROUTING_RULES)
      : checks.rules.used(rules, MAX_ROUTING_RULES),
  );
  return LEVELS.flatMap((level) => items.filter((item) => item.level === level));
}
