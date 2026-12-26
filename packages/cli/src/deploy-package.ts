import { createDatabase, findDatabase, listSecrets, queryDatabase } from './cloudflare.ts';
import { InstallError, missingSecrets, type Environment } from './install.ts';
import {
  buildPackageConfig,
  PackageConfigError,
  readPackageInstallation,
  type PackageInstallation,
} from './package-config.ts';
import type { Wrangler } from './wrangler.ts';

export interface PackageEnvironment extends Pick<
  Environment,
  'messages' | 'print' | 'withSecretsFile' | 'waitUntilHealthy' | 'writeConfig' | 'readBaseConfig'
> {
  wrangler: Wrangler;
  /** Nome que o Cloudflare dá ao Worker no build, mesmo que o arquivo diga outro. */
  workerName: string | undefined;
  /** `wrangler.jsonc` como veio no pacote. */
  readTemplate: () => string;
  /** `wrangler.jsonc` da cópia, já com os recursos da pessoa. */
  readConfig: () => string;
  readSubdomain: () => Promise<string>;
  findDomainOwner: (domain: string) => Promise<string | undefined>;
  hasRecords: (domain: string) => Promise<boolean>;
}

function readInstallation(environment: PackageEnvironment): PackageInstallation {
  try {
    const { readConfig, readTemplate, workerName } = environment;
    const installation = readPackageInstallation(readTemplate(), readConfig());
    return { ...installation, name: workerName ?? installation.name };
  } catch (error) {
    if (!(error instanceof PackageConfigError)) throw error;
    throw new InstallError(environment.messages.package.invalidConfig(error.message));
  }
}

/** Sem terminal, o Wrangler troca um registro DNS que já existe sem perguntar. */
async function requireFreeDomain(
  { findDomainOwner, hasRecords, messages }: PackageEnvironment,
  domain: string,
  name: string,
): Promise<void> {
  const owner = await findDomainOwner(domain);
  if (owner === name) return;
  if (owner !== undefined || (await hasRecords(domain))) {
    throw new InstallError(messages.package.domainTaken(domain));
  }
}

async function hasAccounts(wrangler: Wrangler, database: string): Promise<boolean> {
  const rows = await queryDatabase(wrangler, database, 'SELECT 1 FROM users LIMIT 1');
  return (rows?.[0]?.length ?? 0) > 0;
}

/** Publica o pacote no build do Cloudflare, sem perguntas. Pode ser repetido. */
export async function deployPackage(environment: PackageEnvironment): Promise<void> {
  const { messages, print, wrangler } = environment;
  const installation = readInstallation(environment);
  const { name, domain, database } = installation;
  if (domain !== undefined) await requireFreeDomain(environment, domain, name);
  const url = `https://${domain ?? `${name}.${await environment.readSubdomain()}.workers.dev`}`;
  print(`${messages.worker}: ${name}`);
  print(`${messages.address}: ${url}`);

  const databaseId =
    database.id ??
    (await findDatabase(wrangler, database.name)) ??
    (await createDatabase(wrangler, database.name));
  const { SETUP_CODE, ...keys } = missingSecrets((await listSecrets(wrangler, name)) ?? [], true);
  // Enquanto não há conta, cada publicação mostra um código novo: o anterior pode ter se perdido.
  const isInUse = await hasAccounts(wrangler, database.name);
  const setupCode = isInUse ? undefined : SETUP_CODE;
  // O botão sugere um banco que já exista com o mesmo nome. Uma chave nova não abriria os dados.
  if (isInUse && keys.ENCRYPTION_KEY !== undefined) {
    throw new InstallError(messages.package.databaseInUse(database.name));
  }
  const secrets = { ...keys, ...(setupCode !== undefined && { SETUP_CODE: setupCode }) };
  const config = environment.writeConfig(
    buildPackageConfig(environment.readBaseConfig(), installation, databaseId, url),
  );

  // O banco vem antes: a versão publicada continua funcionando com as colunas novas.
  print(messages.migrating);
  const migrate = ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', config];
  if (!(await wrangler.attach(migrate))) throw new InstallError(messages.migrationFailed);

  print(messages.deploying);
  const deployed = await environment.withSecretsFile(JSON.stringify(secrets), (file) =>
    wrangler.attach(['deploy', '--config', config, '--secrets-file', file]),
  );
  if (!deployed) throw new InstallError(messages.deployFailed);

  print(messages.waiting);
  print((await environment.waitUntilHealthy(url)) ? messages.ready(url) : messages.notReady(url));
  // Por último, para ficar à vista no fim do registro do build.
  if (setupCode !== undefined) print(messages.package.setupCode(setupCode));
}
