import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

import { addAddress } from './add-address.ts';
import { CloudflareError } from './cloudflare.ts';
import { findPort, startDemo } from './demo-worker.ts';
import { runDemo } from './demo.ts';
import { readDmarc } from './dmarc.ts';
import { enableDomain } from './enable-sending.ts';
import { waitUntilHealthy } from './health.ts';
import { install, InstallError, type Environment } from './install.ts';
import { messagesFor } from './messages.ts';
import { readCommand, UsageError } from './options.ts';
import { restoreBackup } from './restore.ts';
import { createWrangler } from './wrangler.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const WORKER = path.join(ROOT, 'apps/worker');
/** Ao lado do original, para os caminhos relativos valerem. Está no .gitignore. */
const INSTALLED_CONFIG = path.join(WORKER, 'wrangler.install.json');

const { locale } = Intl.DateTimeFormat().resolvedOptions();
const messages = messagesFor(locale);

const environment: Environment = {
  messages,
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
  wranglerFor: (accountId) => createWrangler(WORKER, accountId),
  print: (text) => {
    console.log(text);
  },
  ask: async (question) => {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await terminal.question(question);
    } finally {
      terminal.close();
    }
  },
  buildWeb: () =>
    new Promise((resolve, reject) => {
      const child = spawn('pnpm --filter @andoriko/web build', {
        cwd: ROOT,
        stdio: 'inherit',
        // No Windows, o pnpm é um .cmd e só abre pelo shell. O comando é fixo.
        shell: true,
      });
      child.on('error', reject);
      child.on('close', (code) => {
        resolve(code === 0);
      });
    }),
  readBaseConfig: () => readFileSync(path.join(WORKER, 'wrangler.jsonc'), 'utf8'),
  readInstalledConfig: () =>
    existsSync(INSTALLED_CONFIG) ? readFileSync(INSTALLED_CONFIG, 'utf8') : undefined,
  writeConfig: (content) => {
    writeFileSync(INSTALLED_CONFIG, content);
    return INSTALLED_CONFIG;
  },
  withSecretsFile: async (content, action) => {
    const directory = mkdtempSync(path.join(tmpdir(), 'andoriko-'));
    try {
      const file = path.join(directory, 'secrets.json');
      writeFileSync(file, content, { mode: 0o600 });
      return await action(file);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  waitUntilHealthy,
  readDmarc,
};

function describeError(error: unknown): string {
  if (error instanceof UsageError) return `${messages.usage(error.message)}\n\n${messages.help}`;
  if (error instanceof InstallError) return error.message;
  if (error instanceof CloudflareError) return messages.failed(error.message);
  throw error;
}

try {
  const command = readCommand(process.argv.slice(2));
  if (command.name === 'help') {
    console.log(messages.help);
  } else if (command.name === 'demo') {
    await runDemo({
      ...environment,
      locale: locale.startsWith('pt') ? 'pt-BR' : 'en',
      fetch,
      findPort,
      start: (port, variables) => startDemo(WORKER, messages, port, variables),
    });
  } else if (process.stdin.isTTY && process.stdout.isTTY) {
    if (command.name === 'install') await install(environment, command.options);
    else if (command.name === 'restore') {
      // O pnpm troca de pasta: o caminho vale a partir de onde a pessoa estava.
      const file = path.resolve(process.env.INIT_CWD ?? '.', command.options.file);
      await restoreBackup({ ...environment, fetch }, { ...command.options, file });
    } else if (command.name === 'enable-domain') await enableDomain(environment, command.options);
    else await addAddress(environment, command.options);
  } else {
    // Sem terminal, o Wrangler troca registros DNS existentes sem perguntar.
    throw new InstallError(messages.needsTerminal);
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
