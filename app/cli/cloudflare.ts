import type { Output, Wrangler } from './wrangler.ts';

/** O Cloudflare recusou ou não respondeu. A mensagem traz a saída do Wrangler. */
export class CloudflareError extends Error {}

const BUCKET_EXISTS = /\b10004\b/;

function requireOk(output: Output): Output {
  if (!output.ok) throw new CloudflareError(output.text.trim());
  return output;
}

export interface Account {
  id: string;
  name: string;
}

/** Contas que o login alcança, ou `undefined` se ninguém entrou. Um token pode não listar nenhuma. */
export async function listAccounts(wrangler: Wrangler): Promise<Account[] | undefined> {
  const output = await wrangler.capture(['whoami', '--json']);
  if (!output.ok && output.stdout.includes('"loggedIn"')) return undefined;
  const { accounts } = JSON.parse(requireOk(output).stdout) as { accounts: Account[] };
  return accounts;
}

export async function findDatabase(wrangler: Wrangler, name: string): Promise<string | undefined> {
  const output = requireOk(await wrangler.capture(['d1', 'list', '--json']));
  const databases = JSON.parse(output.stdout) as { uuid: string; name: string }[];
  return databases.find((database) => database.name === name)?.uuid;
}

export async function createDatabase(wrangler: Wrangler, name: string): Promise<string> {
  requireOk(await wrangler.capture(['d1', 'create', name]));
  const id = await findDatabase(wrangler, name);
  if (id === undefined) throw new CloudflareError(`D1: ${name}`);
  return id;
}

/** Devolve `false` se o bucket já existia na conta. */
export async function ensureBucket(wrangler: Wrangler, name: string): Promise<boolean> {
  const output = await wrangler.capture(['r2', 'bucket', 'create', name]);
  if (!output.ok && BUCKET_EXISTS.test(output.text)) return false;
  requireOk(output);
  return true;
}

/**
 * O Wrangler só cria sozinho as filas em que o Worker publica, e a de falhas é só de leitura.
 * Devolve `false` se a fila já existia.
 */
export async function ensureQueue(wrangler: Wrangler, name: string): Promise<boolean> {
  const found = await wrangler.capture(['queues', 'info', name]);
  if (found.ok) return false;
  if (!found.text.includes(`Queue "${name}" does not exist`)) requireOk(found);
  requireOk(await wrangler.capture(['queues', 'create', name]));
  return true;
}

/**
 * Nomes dos segredos do Worker, ou `undefined` se ele não existe. Qualquer outra falha interrompe:
 * tratar um erro de rede como "não existe" trocaria a chave que cifra os dados.
 */
export async function listSecrets(
  wrangler: Wrangler,
  worker: string,
): Promise<string[] | undefined> {
  const output = await wrangler.capture(['secret', 'list', '--name', worker, '--format', 'json']);
  // O Wrangler troca o código da API por este texto, e só quando o Worker não existe.
  if (!output.ok && output.text.includes(`Worker "${worker}" not found`)) return undefined;
  const secrets = JSON.parse(requireOk(output).stdout) as { name: string }[];
  return secrets.map(({ name }) => name);
}

type Row = Record<string, unknown>;

/** Linhas de cada comando, ou `undefined` se falta uma tabela: a instalação é de versão anterior. */
export async function queryDatabase(
  wrangler: Wrangler,
  name: string,
  sql: string,
): Promise<Row[][] | undefined> {
  const output = await wrangler.capture([
    ...['d1', 'execute', name, '--remote', '--json', '--command', sql],
  ]);
  if (!output.ok && output.text.includes('no such table')) return undefined;
  const results = JSON.parse(requireOk(output).stdout) as { results: Row[] }[];
  return results.map(({ results: rows }) => rows);
}

/** O domínio recebe e-mail pelo Cloudflare. */
export async function isRoutingReady(wrangler: Wrangler, domain: string): Promise<boolean> {
  const output = requireOk(await wrangler.capture(['email', 'routing', 'settings', domain]));
  return /^\s*Enabled:\s+true\s*$/m.test(output.stdout);
}

const RULE = /^\s*Matchers:\s+(.*)\n\s*Actions:\s+(.*)$/gm;
const NO_RULES = /No (custom )?routing rules found/;

/**
 * Para onde vai o e-mail do endereço, como `worker:nome`, ou `undefined` se ele não tem regra.
 * O Wrangler não oferece JSON aqui. Uma saída que não dá para entender interrompe: supor que não
 * há regra poderia desviar o e-mail de outro sistema.
 */
export async function findRuleTarget(
  wrangler: Wrangler,
  domain: string,
  address: string,
): Promise<string | undefined> {
  const output = requireOk(await wrangler.capture(['email', 'routing', 'rules', 'list', domain]));
  const rules = [...output.stdout.matchAll(RULE)];
  const announced = output.stdout.match(/^Rule: /gm)?.length ?? 0;
  if (rules.length !== announced || (announced === 0 && !NO_RULES.test(output.stdout))) {
    throw new CloudflareError(output.text.trim());
  }
  const rule = rules.find(([, matchers = '']) =>
    matchers.toLowerCase().split(', ').includes(`to:${address}`),
  );
  return rule?.[2]?.trim();
}

export async function createWorkerRule(
  wrangler: Wrangler,
  domain: string,
  address: string,
  worker: string,
): Promise<void> {
  requireOk(
    await wrangler.capture([
      ...['email', 'routing', 'rules', 'create', domain, '--name', `Andoriko: ${address}`],
      ...['--match-type', 'literal', '--match-field', 'to', '--match-value', address],
      ...['--action-type', 'worker', '--action-value', worker],
    ]),
  );
}

const ZONE = /^│\s*(\S+)\s*│\s*([\da-f]{32})\s*│/gm;

/** Id da zona do domínio ou do domínio acima dele. O Wrangler só o mostra nesta lista. */
export async function findZoneId(wrangler: Wrangler, domain: string): Promise<string | undefined> {
  const output = requireOk(await wrangler.capture(['email', 'routing', 'list']));
  return [...output.stdout.matchAll(ZONE)]
    .map(([, zone = '', id = '']) => ({ zone, id }))
    .filter(({ zone }) => domain === zone || domain.endsWith(`.${zone}`))
    .toSorted((a, b) => b.zone.length - a.zone.length)[0]?.id;
}

export async function isSendingReady(wrangler: Wrangler, domain: string): Promise<boolean> {
  const output = await wrangler.capture(['email', 'sending', 'settings', domain]);
  if (!output.ok && output.text.includes('No sending subdomain found')) return false;
  const enabled = /^\s*Enabled:\s+(true|false)\s*$/m.exec(requireOk(output).stdout)?.[1];
  // Supor que está desativado mostraria um plano errado.
  if (enabled === undefined) throw new CloudflareError(output.text.trim());
  return enabled === 'true';
}

export async function enableSending(wrangler: Wrangler, domain: string): Promise<void> {
  requireOk(await wrangler.capture(['email', 'sending', 'enable', domain]));
}

const EVENT_SOURCE = 'email.sending';
const EVENTS = ['delivered', 'deferred', 'bounced', 'failed', 'rejected', 'complained'];

/** Domínios que já avisam a fila, ou `undefined` se ela não existe. */
export async function listEventDomains(
  wrangler: Wrangler,
  queue: string,
): Promise<string[] | undefined> {
  const output = await wrangler.capture([
    ...['queues', 'subscription', 'list', queue, '--json', '--per-page', '100'],
  ]);
  if (!output.ok && output.text.includes(`Queue "${queue}" does not exist`)) return undefined;
  const subscriptions = JSON.parse(requireOk(output).stdout) as {
    source: { type: string; domain?: string };
  }[];
  return subscriptions.flatMap(({ source }) =>
    source.type === EVENT_SOURCE && source.domain !== undefined ? [source.domain] : [],
  );
}

export async function subscribeToEvents(
  wrangler: Wrangler,
  queue: string,
  zoneId: string,
  domain: string,
): Promise<void> {
  requireOk(
    await wrangler.capture([
      ...['queues', 'subscription', 'create', queue, '--source', EVENT_SOURCE],
      ...['--events', EVENTS.map((event) => `message.${event}`).join(',')],
      ...['--zone-id', zoneId, '--domain', domain, '--name', `${queue} ${domain}`],
    ]),
  );
}
