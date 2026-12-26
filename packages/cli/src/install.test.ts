import { setupCodeSchema } from '@andoriko/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { CloudflareError } from './cloudflare.ts';
import { install, InstallError, type Environment } from './install.ts';
import { messagesFor } from './messages.ts';
import type { InstallOptions } from './options.ts';
import type { Output } from './wrangler.ts';

const BASE = `{
  // comentário
  "main": "src/index.ts",
  "limits": { "cpu_ms": 30000 },
  "d1_databases": [{ "binding": "DB", "database_name": "andoriko", "migrations_dir": "migrations" }],
  "r2_buckets": [
    { "binding": "RAW", "bucket_name": "andoriko-raw" },
    { "binding": "BACKUP", "bucket_name": "andoriko-backup" },
  ],
  "queues": {
    "producers": [
      { "binding": "INBOUND", "queue": "andoriko-inbound" },
      { "binding": "OUTBOUND", "queue": "andoriko-outbound" },
      { "binding": "BACKUPS", "queue": "andoriko-backup" },
    ],
    "consumers": [
      { "queue": "andoriko-inbound", "dead_letter_queue": "andoriko-inbound-failed" },
      { "queue": "andoriko-inbound-failed" },
      { "queue": "andoriko-outbound" },
      { "queue": "andoriko-outbound-events" },
      { "queue": "andoriko-backup" },
    ],
  },
}`;
const OPTIONS: InstallOptions = {
  domain: 'mail.example.com',
  name: 'andoriko',
  newSetupCode: false,
};

/** Saída real do Wrangler 4.177, com as cores. */
const WORKER_NOT_FOUND =
  '\u001B[31m✘ \u001B[41;31m[\u001B[41;97mERROR\u001B[41;31m]\u001B[0m \u001B[1mWorker "andoriko" not found.\u001B[0m\n\n  If this is a new Worker, run `wrangler deploy` first to create it.';

const ok = (stdout = ''): Output => ({ ok: true, stdout, text: stdout });
const fail = (text: string): Output => ({ ok: false, stdout: '', text });

/** Imita a conta do Cloudflare e guarda tudo o que foi feito nela. */
class FakeCloudflare implements Environment {
  readonly messages = messagesFor('pt-BR');
  accountId: string | undefined;
  loggedIn = true;
  accounts = [{ id: 'conta-1', name: 'Pessoal' }];
  databases: { uuid: string; name: string }[] = [];
  buckets: string[] = [];
  queues: string[] = [];
  secrets: Record<string, string> | undefined;
  config: string | undefined;
  printed = '';
  answers = ['s'];
  usedAccounts: (string | undefined)[] = [];
  calls: string[] = [];
  failing: string | undefined;

  wranglerFor = (accountId?: string) => {
    this.usedAccounts.push(accountId);
    return {
      capture: (args: string[]) => Promise.resolve(this.run(args)),
      attach: (args: string[]) => Promise.resolve(this.run(args).ok),
    };
  };
  print = (text: string) => {
    this.printed += `${text}\n`;
  };
  ask = () => Promise.resolve(this.answers.shift() ?? '');
  buildWeb = () => Promise.resolve(true);
  readBaseConfig = () => BASE;
  readInstalledConfig = () => this.config;
  writeConfig = (content: string) => {
    this.config = content;
    return '/repo/wrangler.install.json';
  };
  withSecretsFile = <T>(content: string, action: (path: string) => Promise<T>) => action(content);
  readDmarc = () => Promise.resolve(undefined);
  waitUntilHealthy = () => Promise.resolve(true);

  /** Comandos que alteram a conta. */
  get changes(): string[] {
    return this.calls.filter((call) => /create|apply|deploy/.test(call));
  }

  private run(args: string[]): Output {
    const command = args.join(' ');
    this.calls.push(command);
    if (this.failing !== undefined && command.startsWith(this.failing)) return fail('sem rede');
    if (command === 'whoami --json') {
      if (!this.loggedIn) {
        return { ok: false, stdout: '{"loggedIn":false}', text: '{"loggedIn":false}' };
      }
      return ok(JSON.stringify({ loggedIn: true, accounts: this.accounts }));
    }
    if (command === 'd1 list --json') return ok(JSON.stringify(this.databases));
    if (command.startsWith('d1 create')) {
      this.databases.push({ uuid: `id-${args[2] ?? ''}`, name: args[2] ?? '' });
      return ok('Would you like Wrangler to add it?');
    }
    if (command.startsWith('r2 bucket create')) {
      const name = args[3] ?? '';
      if (this.buckets.includes(name)) return fail('already exists, and you own it [code: 10004]');
      this.buckets.push(name);
      return ok();
    }
    if (command.startsWith('queues info')) {
      const name = args[2] ?? '';
      return this.queues.includes(name) ? ok() : fail(`Queue "${name}" does not exist.`);
    }
    if (command.startsWith('queues create')) {
      this.queues.push(args[2] ?? '');
      return ok();
    }
    if (command.startsWith('secret list')) {
      if (this.secrets === undefined) {
        return fail(WORKER_NOT_FOUND.replace('andoriko', args[3] ?? ''));
      }
      return ok(JSON.stringify(Object.keys(this.secrets).map((name) => ({ name }))));
    }
    if (command.startsWith('d1 migrations apply')) return ok();
    if (command.startsWith('deploy')) {
      this.secrets = {
        ...this.secrets,
        ...(JSON.parse(args.at(-1) ?? '{}') as Record<string, string>),
      };
      return ok();
    }
    throw new Error(`Comando inesperado: ${command}`);
  }
}

let cloud: FakeCloudflare;

beforeEach(() => {
  cloud = new FakeCloudflare();
});

describe('instalar', () => {
  it('cria tudo e mostra o código aceito pela API', async () => {
    await install(cloud, OPTIONS);
    expect(cloud.databases).toHaveLength(1);
    expect(cloud.buckets).toEqual(['andoriko-raw', 'andoriko-backup']);
    expect(cloud.secrets?.ENCRYPTION_KEY).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    const code = cloud.secrets?.SETUP_CODE ?? '';
    expect(setupCodeSchema.safeParse(code).success).toBe(true);
    expect(cloud.printed).toContain(code);
    expect(cloud.printed).not.toContain(cloud.secrets?.ENCRYPTION_KEY);
    expect(cloud.secrets?.PUSH_KEY).toMatch(/^B[\w-]{86}\.[\w-]{43}$/);
    expect(cloud.printed).not.toContain(cloud.secrets?.PUSH_KEY);
    expect(cloud.printed).toContain('Pronto: https://mail.example.com');
    expect(JSON.parse(cloud.config ?? '')).toEqual({
      name: 'andoriko',
      main: 'src/index.ts',
      limits: { cpu_ms: 30000 },
      workers_dev: false,
      preview_urls: false,
      routes: [{ pattern: 'mail.example.com', custom_domain: true }],
      vars: { APP_URL: 'https://mail.example.com', WORKER_NAME: 'andoriko' },
      d1_databases: [
        {
          binding: 'DB',
          database_name: 'andoriko',
          database_id: 'id-andoriko',
          migrations_dir: 'migrations',
        },
      ],
      r2_buckets: [
        { binding: 'RAW', bucket_name: 'andoriko-raw' },
        { binding: 'BACKUP', bucket_name: 'andoriko-backup' },
      ],
      queues: {
        producers: [
          { binding: 'INBOUND', queue: 'andoriko-inbound' },
          { binding: 'OUTBOUND', queue: 'andoriko-outbound' },
          { binding: 'BACKUPS', queue: 'andoriko-backup' },
        ],
        consumers: [
          { queue: 'andoriko-inbound', dead_letter_queue: 'andoriko-inbound-failed' },
          { queue: 'andoriko-inbound-failed' },
          { queue: 'andoriko-outbound' },
          { queue: 'andoriko-outbound-events' },
          { queue: 'andoriko-backup' },
        ],
      },
    });
    expect(cloud.queues).toEqual([
      'andoriko-inbound',
      'andoriko-inbound-failed',
      'andoriko-outbound',
      'andoriko-outbound-events',
      'andoriko-backup',
    ]);
  });

  it('com outro nome, não usa nada da instalação padrão', async () => {
    await install(cloud, { ...OPTIONS, name: 'teste' });
    expect(cloud.queues).toEqual([
      'teste-inbound',
      'teste-inbound-failed',
      'teste-outbound',
      'teste-outbound-events',
      'teste-backup',
    ]);
    expect(cloud.buckets).toEqual(['teste-raw', 'teste-backup']);
    expect(cloud.config).not.toContain('andoriko');
  });

  it('só cria a fila quando tem certeza de que ela não existe', async () => {
    cloud.failing = 'queues info';
    await expect(install(cloud, OPTIONS)).rejects.toThrow(CloudflareError);
    expect(cloud.queues).toEqual([]);
  });

  it('rodar de novo não duplica nada nem troca os segredos', async () => {
    await install(cloud, OPTIONS);
    const { databases, buckets, queues, secrets, config } = structuredClone({
      databases: cloud.databases,
      buckets: cloud.buckets,
      queues: cloud.queues,
      secrets: cloud.secrets,
      config: cloud.config,
    });
    cloud.answers = ['s'];
    cloud.printed = '';
    await install(cloud, { ...OPTIONS, domain: undefined });
    expect(cloud).toMatchObject({ databases, buckets, queues, secrets, config });
    expect(cloud.printed).not.toContain('Código de configuração');
  });

  it('continua de onde parou, em qualquer etapa que falhe', async () => {
    for (const failing of [
      'd1 create',
      'r2 bucket create',
      'queues create',
      'd1 migrations',
      'deploy',
    ]) {
      cloud = new FakeCloudflare();
      cloud.answers = ['s', 's'];
      cloud.failing = failing;
      await expect(install(cloud, OPTIONS)).rejects.toThrow();
      cloud.failing = undefined;
      await install(cloud, OPTIONS);
      expect(cloud.databases).toHaveLength(1);
      expect(cloud.buckets).toHaveLength(2);
      expect(cloud.queues).toHaveLength(5);
      expect(cloud.printed).toContain(cloud.secrets?.SETUP_CODE);
    }
  });

  it('não altera nada sem a confirmação', async () => {
    cloud.answers = [''];
    await install(cloud, OPTIONS);
    expect(cloud.changes).toEqual([]);
    expect(cloud.config).toBeUndefined();
  });
});

describe('segredos', () => {
  it('uma falha ao ler os segredos interrompe, em vez de trocar a chave', async () => {
    await install(cloud, OPTIONS);
    const changes = cloud.changes.length;
    cloud.answers = ['s'];
    cloud.failing = 'secret list';
    await expect(install(cloud, OPTIONS)).rejects.toThrow(CloudflareError);
    expect(cloud.changes).toHaveLength(changes);
  });

  it('troca só o código de configuração quando pedido', async () => {
    await install(cloud, OPTIONS);
    const before = { ...cloud.secrets };
    cloud.answers = ['s'];
    await install(cloud, { ...OPTIONS, newSetupCode: true });
    expect(cloud.secrets?.ENCRYPTION_KEY).toBe(before.ENCRYPTION_KEY);
    expect(cloud.secrets?.PUSH_KEY).toBe(before.PUSH_KEY);
    expect(cloud.secrets?.SETUP_CODE).not.toBe(before.SETUP_CODE);
    expect(cloud.printed).toContain(cloud.secrets?.SETUP_CODE);
  });

  it('avisa quando o banco existe e a chave se perdeu', async () => {
    await install(cloud, OPTIONS);
    cloud.secrets = undefined;
    cloud.answers = ['n'];
    await install(cloud, OPTIONS);
    expect(cloud.printed).toContain('Uma nova será criada');
  });
});

describe('conta e endereço', () => {
  it('pede para entrar no Cloudflare', async () => {
    cloud.loggedIn = false;
    await expect(install(cloud, OPTIONS)).rejects.toThrow(cloud.messages.needsLogin);
  });

  it('com um token que não lista contas, usa a conta informada', async () => {
    cloud.accounts = [];
    await expect(install(cloud, OPTIONS)).rejects.toThrow('CLOUDFLARE_ACCOUNT_ID');
    cloud.accountId = 'conta-9';
    await install(cloud, OPTIONS);
    expect(cloud.usedAccounts.at(-1)).toBe('conta-9');
  });

  it('usa a conta escolhida em todos os comandos seguintes', async () => {
    cloud.accounts.push({ id: 'conta-2', name: 'Empresa' });
    cloud.answers = ['2', 's'];
    await install(cloud, OPTIONS);
    expect(cloud.usedAccounts).toEqual([undefined, 'conta-2']);
  });

  it('recusa uma escolha de conta inválida', async () => {
    cloud.accounts.push({ id: 'conta-2', name: 'Empresa' });
    cloud.answers = ['9'];
    await expect(install(cloud, OPTIONS)).rejects.toThrow(InstallError);
    expect(cloud.changes).toEqual([]);
  });

  it('exige o endereço na primeira vez e avisa quando ele muda', async () => {
    await expect(install(cloud, { ...OPTIONS, domain: undefined })).rejects.toThrow('--domain');
    await install(cloud, OPTIONS);
    cloud.answers = ['n'];
    await install(cloud, { ...OPTIONS, domain: 'novo.example.com' });
    expect(cloud.printed).toContain('o endereço anterior era mail.example.com');
  });
});
