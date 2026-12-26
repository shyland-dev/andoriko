import {
  createDatabase,
  ensureBucket,
  ensureQueue,
  findDatabase,
  listAccounts,
  listSecrets,
  type Account,
} from './cloudflare.ts';
import type { Messages } from './messages.ts';
import type { InstallOptions } from './options.ts';
import { createEncryptionKey, createPushKey, createSetupCode } from './secrets.ts';
import { bucketsOf, buildWorkerConfig, queuesOf, readInstalledDomain } from './worker-config.ts';
import type { Wrangler } from './wrangler.ts';

/** Tudo o que sai do processo passa por aqui, para os testes não tocarem em nada real. */
export interface Environment {
  messages: Messages;
  /** Conta fixada por `CLOUDFLARE_ACCOUNT_ID`. */
  accountId: string | undefined;
  wranglerFor: (accountId?: string) => Wrangler;
  print: (text: string) => void;
  ask: (question: string) => Promise<string>;
  buildWeb: () => Promise<boolean>;
  readBaseConfig: () => string;
  readInstalledConfig: () => string | undefined;
  /** Grava a configuração desta instalação e devolve o caminho. */
  writeConfig: (content: string) => string;
  /** Entrega o caminho de um arquivo com os segredos, que some quando a ação termina. */
  withSecretsFile: <T>(content: string, action: (path: string) => Promise<T>) => Promise<T>;
  /** Espera a instalação responder. Devolve `false` se o prazo acabar. */
  waitUntilHealthy: (url: string) => Promise<boolean>;
  /** Política DMARC publicada no domínio. */
  readDmarc(domain: string): Promise<string | undefined>;
}

/** Interrompe com uma mensagem já pronta para a pessoa. */
export class InstallError extends Error {}

export async function chooseAccount(environment: Environment): Promise<Account> {
  const { accountId, ask, messages, print } = environment;
  const accounts = await listAccounts(environment.wranglerFor(accountId));
  if (accounts === undefined) throw new InstallError(messages.needsLogin);
  if (accountId !== undefined) {
    return accounts.find(({ id }) => id === accountId) ?? { id: accountId, name: accountId };
  }
  const [first] = accounts;
  if (first === undefined) throw new InstallError(messages.needsAccount);
  if (accounts.length === 1) return first;

  print(messages.chooseAccount);
  accounts.forEach(({ name }, index) => {
    print(`  ${(index + 1).toString()}. ${name}`);
  });
  const chosen = accounts[Number(await ask(messages.accountNumber)) - 1];
  if (chosen === undefined) throw new InstallError(messages.invalidChoice);
  return chosen;
}

/**
 * Só cria o que falta: trocar a chave de criptografia deixaria dados ilegíveis, e trocar a das
 * notificações desligaria todos os aparelhos.
 */
export function missingSecrets(existing: string[], newSetupCode: boolean): Record<string, string> {
  return {
    ...(!existing.includes('ENCRYPTION_KEY') && { ENCRYPTION_KEY: createEncryptionKey() }),
    ...(!existing.includes('PUSH_KEY') && { PUSH_KEY: createPushKey() }),
    ...((newSetupCode || !existing.includes('SETUP_CODE')) && { SETUP_CODE: createSetupCode() }),
  };
}

/** Cria ou atualiza a instalação. Pode ser repetido depois de qualquer falha. */
export async function install(environment: Environment, options: InstallOptions): Promise<void> {
  const { messages, print } = environment;
  const { name } = options;
  const previous = readInstalledDomain(environment.readInstalledConfig() ?? '{}', name);
  const domain = options.domain ?? previous;
  if (domain === undefined) throw new InstallError(messages.needsDomain);

  const account = await chooseAccount(environment);
  const wrangler = environment.wranglerFor(account.id);
  const [existingDatabase, existingSecrets] = await Promise.all([
    findDatabase(wrangler, name),
    listSecrets(wrangler, name),
  ]);
  const secrets = missingSecrets(existingSecrets ?? [], options.newSetupCode);

  print(messages.plan);
  print(`  ${messages.account}: ${account.name}`);
  print(`  ${messages.address}: https://${domain}`);
  print(`  ${messages.worker}: ${name} (${existingSecrets ? messages.update : messages.create})`);
  print(`  ${messages.database}: ${name} (${existingDatabase ? messages.reuse : messages.create})`);
  print(`  ${messages.bucket}: ${bucketsOf(name).join(', ')} (${messages.createIfMissing})`);
  print(`  ${messages.queues}: ${queuesOf(name).join(', ')} (${messages.createIfMissing})`);
  if (previous !== undefined && previous !== domain) print(messages.domainChanged(previous));
  if (existingDatabase !== undefined && secrets.ENCRYPTION_KEY !== undefined) {
    print(messages.newKeyForOldData);
  }
  if (!messages.yes.test((await environment.ask(messages.confirm)).trim())) {
    print(messages.cancelled);
    return;
  }

  print(messages.building);
  if (!(await environment.buildWeb())) throw new InstallError(messages.buildFailed);

  print(messages.preparing);
  const databaseId = existingDatabase ?? (await createDatabase(wrangler, name));
  for (const bucket of bucketsOf(name)) await ensureBucket(wrangler, bucket);
  for (const queue of queuesOf(name)) await ensureQueue(wrangler, queue);
  const config = environment.writeConfig(
    buildWorkerConfig(environment.readBaseConfig(), { name, domain, databaseId }),
  );

  // O banco vem antes: a versão publicada continua funcionando com as colunas novas.
  print(messages.migrating);
  const migrate = ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', config];
  if (!(await wrangler.attach(migrate))) throw new InstallError(messages.migrationFailed);

  print(messages.deploying);
  const deployed = await environment.withSecretsFile(JSON.stringify(secrets), (file) =>
    wrangler.attach(['deploy', '--config', config, '--secrets-file', file]),
  );
  // Mesmo com falha: o Worker pode ter subido e só o endereço ter sido recusado.
  if (secrets.SETUP_CODE !== undefined) print(messages.setupCode(secrets.SETUP_CODE));
  if (!deployed) throw new InstallError(messages.deployFailed);

  const url = `https://${domain}`;
  print(messages.waiting);
  print((await environment.waitUntilHealthy(url)) ? messages.ready(url) : messages.notReady(url));
}
