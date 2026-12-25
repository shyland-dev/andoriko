import { DOMAIN } from './options.ts';
import { parseConfig, type Json } from './worker-config.ts';

/** O que o botão "Deploy to Cloudflare" criou e gravou no `wrangler.jsonc` da cópia. */
export interface PackageInstallation {
  name: string;
  /** Endereço próprio. Sem ele, a instalação fica no `workers.dev`. */
  domain: string | undefined;
  database: { name: string; id: string | undefined };
  /** Nome escolhido para cada bucket, pelo binding. */
  buckets: Map<string, string>;
  /** Nome escolhido para cada fila, pelo nome original. */
  queues: Map<string, string>;
}

/** O que precisa ser corrigido no `wrangler.jsonc`, já com o campo. */
export class PackageConfigError extends Error {}

/** Vai no modelo, no lugar do id que o Cloudflare preenche. */
export const NO_DATABASE = '00000000-0000-0000-0000-000000000000';

/** Sem endereço próprio. O formulário do botão não aceita um campo vazio. */
export const NO_DOMAIN = 'workers.dev';

/** Filas em que o Worker não publica. O botão só cria as que têm um binding. */
const READ_ONLY_QUEUES = [
  { binding: 'INBOUND_FAILED', queue: 'andoriko-inbound-failed' },
  { binding: 'OUTBOUND_EVENTS', queue: 'andoriko-outbound-events' },
];

interface Resources {
  d1_databases: Json[];
  r2_buckets: { binding: string; bucket_name: string }[];
  queues: { producers: { binding: string; queue: string }[]; consumers: Json[] };
}

/** `wrangler.jsonc` do pacote: só o que é de cada instalação. O resto muda com a versão. */
export function buildPackageTemplate(base: string): string {
  const config = parseConfig(base);
  const { r2_buckets, queues } = config as unknown as Resources;
  const template = {
    name: config.name,
    main: 'app/worker.js',
    compatibility_date: config.compatibility_date,
    vars: { APP_DOMAIN: NO_DOMAIN },
    d1_databases: [{ binding: 'DB', database_name: 'andoriko', database_id: NO_DATABASE }],
    r2_buckets,
    queues: { producers: [...queues.producers, ...READ_ONLY_QUEUES] },
  };
  return `${JSON.stringify(template, null, 2)}\n`;
}

/** Configuração da versão, com os caminhos do pacote. Vira a da instalação ao publicar. */
export function buildPackageBase(base: string): string {
  const config = parseConfig(base);
  const result = {
    ...config,
    $schema: undefined,
    main: 'worker.js',
    // O Worker já vem compilado.
    no_bundle: true,
    find_additional_modules: false,
    assets: { ...(config.assets as Json), directory: 'public' },
  };
  return `${JSON.stringify(result, null, 2)}\n`;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new PackageConfigError(field);
  return value;
}

/** Lê o que a pessoa e o Cloudflare preencheram. `template` diz quais recursos são esperados. */
export function readPackageInstallation(template: string, current: string): PackageInstallation {
  const expected = parseConfig(template) as unknown as Resources;
  const config = parseConfig(current) as Partial<Resources> & Json;
  const vars = (config.vars ?? {}) as Json;
  const domain =
    typeof vars.APP_DOMAIN === 'string' ? vars.APP_DOMAIN.trim().toLowerCase() : NO_DOMAIN;
  if (!DOMAIN.test(domain)) throw new PackageConfigError('vars.APP_DOMAIN');

  const database = config.d1_databases?.find(({ binding }) => binding === 'DB');
  const id = database?.database_id;
  const buckets = expected.r2_buckets.map(({ binding }) => {
    const found = config.r2_buckets?.find((bucket) => bucket.binding === binding);
    return [binding, text(found?.bucket_name, `r2_buckets.${binding}`)] as const;
  });
  const queues = expected.queues.producers.map(({ binding, queue }) => {
    const found = config.queues?.producers.find((producer) => producer.binding === binding);
    const name = text(found?.queue, `queues.producers.${binding}`);
    // O Worker reconhece cada fila pelo final do nome.
    if (!name.endsWith(queue.replace('andoriko', ''))) {
      throw new PackageConfigError(`queues.producers.${binding}`);
    }
    return [queue, name] as const;
  });

  return {
    name: text(config.name, 'name'),
    domain: domain === NO_DOMAIN ? undefined : domain,
    database: {
      name: text(database?.database_name, 'd1_databases.DB'),
      id: typeof id === 'string' && id !== NO_DATABASE ? id : undefined,
    },
    buckets: new Map(buckets),
    queues: new Map(queues),
  };
}

/** Junta a versão com o que é da instalação. Não tem segredos. */
export function buildPackageConfig(
  base: string,
  installation: PackageInstallation,
  databaseId: string,
  url: string,
): string {
  const config = parseConfig(base);
  const { d1_databases, r2_buckets, queues } = config as unknown as Resources;
  const { name, domain, database, buckets } = installation;
  const renamed = JSON.stringify(queues).replaceAll(/"(andoriko-[a-z-]+)"/g, (_, queue: string) =>
    JSON.stringify(installation.queues.get(queue) ?? queue),
  );
  const result = {
    ...config,
    name,
    // Um endereço só: as passkeys e a checagem de origem dependem dele.
    workers_dev: domain === undefined,
    preview_urls: false,
    ...(domain !== undefined && { routes: [{ pattern: domain, custom_domain: true }] }),
    vars: { APP_URL: url, WORKER_NAME: name, INSTALLED_BY: 'button' },
    d1_databases: d1_databases.map((item) => ({
      ...item,
      database_name: database.name,
      database_id: databaseId,
    })),
    r2_buckets: r2_buckets.map((bucket) => ({
      ...bucket,
      bucket_name: buckets.get(bucket.binding) ?? bucket.bucket_name,
    })),
    queues: JSON.parse(renamed) as unknown,
  };
  return `${JSON.stringify(result, null, 2)}\n`;
}
