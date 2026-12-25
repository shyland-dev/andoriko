import { parse, type ParseError } from 'jsonc-parser';

export interface Installation {
  name: string;
  domain: string;
  databaseId: string;
}

export const bucketOf = (name: string) => `${name}-raw`;
export const eventQueueOf = (name: string) => `${name}-outbound-events`;
export const queuesOf = (name: string) => [
  `${name}-inbound`,
  `${name}-inbound-failed`,
  `${name}-outbound`,
  eventQueueOf(name),
];

type Json = Record<string, unknown>;

/** Lê o único item da lista. Mais de um indicaria um recurso novo que a CLI ainda não cria. */
function onlyItem(config: Json, key: string): Json {
  const list = config[key];
  if (!Array.isArray(list) || list.length !== 1) throw new Error(`wrangler.jsonc: ${key}`);
  return list[0] as Json;
}

/** Troca o começo do nome de cada fila, que no repositório é sempre `andoriko-`. */
function renameQueues(queues: unknown, name: string): unknown {
  const text = JSON.stringify(queues).replaceAll('"andoriko-', `"${name}-`);
  return JSON.parse(text);
}

/** Junta a configuração do repositório com o que é próprio desta instalação. Não tem segredos. */
export function buildWorkerConfig(
  base: string,
  { name, domain, databaseId }: Installation,
): string {
  const errors: ParseError[] = [];
  const config = parse(base, errors, { allowTrailingComma: true }) as Json;
  if (errors.length > 0) throw new Error('wrangler.jsonc inválido');
  const result = {
    ...config,
    name,
    // Um endereço só: as passkeys e a checagem de origem dependem dele.
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: domain, custom_domain: true }],
    vars: { APP_URL: `https://${domain}`, WORKER_NAME: name },
    d1_databases: [
      { ...onlyItem(config, 'd1_databases'), database_name: name, database_id: databaseId },
    ],
    r2_buckets: [{ ...onlyItem(config, 'r2_buckets'), bucket_name: bucketOf(name) }],
    queues: renameQueues(config.queues, name),
  };
  return `${JSON.stringify(result, null, 2)}\n`;
}

/** Endereço gravado na última instalação feita neste computador. */
export function readInstalledDomain(config: string, name: string): string | undefined {
  const { name: installed, routes } = parse(config) as {
    name?: string;
    routes?: { pattern?: string }[];
  };
  return installed === name ? routes?.[0]?.pattern : undefined;
}
