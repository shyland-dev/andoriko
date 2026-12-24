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
