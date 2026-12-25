import {
  enableSending,
  findDatabase,
  findZoneId,
  isSendingReady,
  listEventDomains,
  subscribeToEvents,
} from './cloudflare.ts';
import { chooseAccount, InstallError, type Environment } from './install.ts';
import type { DomainOptions } from './options.ts';
import { eventQueueOf } from './worker-config.ts';

/** O que o Cloudflare cria ao ativar o envio. A chave do DKIM só existe depois. */
function describeRecords(domain: string, dmarc: string | undefined): string[] {
  const bounce = `cf-bounce.${domain}`;
  return [
    ...[1, 2, 3].map((route) => `MX   ${bounce} → route${route.toString()}.mx.cloudflare.net`),
    `TXT  ${bounce} → v=spf1 include:_spf.mx.cloudflare.net ~all`,
    `TXT  cf-bounce._domainkey.${domain} → DKIM`,
    ...(dmarc === undefined ? [`TXT  _dmarc.${domain} → v=DMARC1; p=reject;`] : []),
  ];
}

/**
 * Ativa o envio em um domínio e a chegada dos avisos de entrega. Só cria, e pode ser repetido: o
 * que já estiver ativo, mesmo por outro sistema, fica como está.
 */
export async function enableDomain(
  environment: Environment,
  { domain, name }: DomainOptions,
): Promise<void> {
  const { messages, print } = environment;
  const account = await chooseAccount(environment);
  const wrangler = environment.wranglerFor(account.id);
  const queue = eventQueueOf(name);

  const [database, zoneId] = await Promise.all([
    findDatabase(wrangler, name),
    findZoneId(wrangler, domain),
  ]);
  if (database === undefined) throw new InstallError(messages.notInstalled(name));
  if (zoneId === undefined) throw new InstallError(messages.routingOff(domain));
  const [isReady, subscribed, dmarc] = await Promise.all([
    isSendingReady(wrangler, domain),
    listEventDomains(wrangler, queue),
    environment.readDmarc(domain),
  ]);
  if (subscribed === undefined) throw new InstallError(messages.needsUpdate);
  const isSubscribed = subscribed.includes(domain);
  if (isReady && isSubscribed) {
    print(messages.sendingReady(domain));
    return;
  }

  print(messages.plan);
  print(`  ${messages.account}: ${account.name}`);
  if (isReady) {
    print(`  ${messages.sendingAlreadyOn(domain)}`);
  } else {
    print(`  ${messages.dnsRecords}:`);
    for (const record of describeRecords(domain, dmarc)) print(`    ${record}`);
    print(dmarc === undefined ? messages.dmarcWarning(domain) : messages.dmarcKept(dmarc));
  }
  if (!isSubscribed) print(`  ${messages.deliveryEvents}: ${domain} → ${queue}`);
  if (!messages.yes.test((await environment.ask(messages.confirm)).trim())) {
    print(messages.cancelled);
    return;
  }

  if (!isReady) await enableSending(wrangler, domain);
  if (!isSubscribed) await subscribeToEvents(wrangler, queue, zoneId, domain);
  print(messages.sendingReady(domain));
}
