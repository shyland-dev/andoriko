import { beforeEach, describe, expect, it } from 'vitest';

import { deployPackage, type PackageEnvironment } from './deploy-package.ts';
import { messagesFor } from './messages.ts';
import { buildPackageBase, buildPackageTemplate } from './package-config.ts';
import type { Json } from './worker-config.ts';
import type { Output } from './wrangler.ts';

const SOURCE = `{
  // comentário
  "name": "andoriko",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-17",
  "assets": { "directory": "../web/dist", "run_worker_first": ["/api/*"] },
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
const TEMPLATE = buildPackageTemplate(SOURCE);
const CODE = /[A-Z2-9]{4}(-[A-Z2-9]{4}){5}/;

const ok = (stdout = ''): Output => ({ ok: true, stdout, text: stdout });
const fail = (text: string): Output => ({ ok: false, stdout: '', text });

/** Imita o build: a cópia já tem os nomes escolhidos e o id do banco. */
class FakeBuild implements PackageEnvironment {
  readonly messages = messagesFor('pt-BR');
  workerName: string | undefined = 'correio';
  source = TEMPLATE.replaceAll('"andoriko', '"correio').replace(/0{8}-.*0{12}/, 'id-do-banco');
  secrets: Record<string, string> | undefined;
  users: object[] | undefined;
  owner: string | undefined;
  taken = false;
  listing: Output | undefined;
  config: Json | undefined;
  printed = '';
  changes: string[] = [];

  wrangler = {
    capture: (args: string[]) => Promise.resolve(this.read(args.join(' '))),
    attach: (args: string[]) => {
      this.changes.push(args[0] ?? '');
      if (args[0] === 'deploy') {
        const added = JSON.parse(args.at(-1) ?? '{}') as Record<string, string>;
        this.secrets = { ...this.secrets, ...added };
      }
      return Promise.resolve(true);
    },
  };
  print = (text: string) => {
    this.printed += `${text}\n`;
  };
  readTemplate = () => TEMPLATE;
  readConfig = () => this.source;
  readBaseConfig = () => buildPackageBase(SOURCE);
  writeConfig = (content: string) => {
    this.config = JSON.parse(content) as Json;
    return '/pacote/app/wrangler.install.json';
  };
  withSecretsFile = <T>(content: string, action: (path: string) => Promise<T>) => action(content);
  waitUntilHealthy = () => Promise.resolve(true);
  readSubdomain = () => Promise.resolve('ana');
  findDomainOwner = () => Promise.resolve(this.owner);
  hasRecords = () => Promise.resolve(this.taken);

  withDomain(domain: string): void {
    this.source = this.source.replace('"APP_DOMAIN": "workers.dev"', `"APP_DOMAIN": "${domain}"`);
  }

  private read(command: string): Output {
    if (command.startsWith('secret list')) {
      if (this.listing !== undefined) return this.listing;
      if (this.secrets === undefined) return fail('Worker "correio" not found.');
      return ok(JSON.stringify(Object.keys(this.secrets).map((name) => ({ name }))));
    }
    if (command.startsWith('d1 execute correio')) {
      if (this.users === undefined) return fail('no such table: users');
      return ok(JSON.stringify([{ results: this.users }]));
    }
    if (command === 'd1 list --json') return ok('[{"uuid":"id-achado","name":"correio"}]');
    throw new Error(`Comando inesperado: ${command}`);
  }
}

let build: FakeBuild;

beforeEach(() => {
  build = new FakeBuild();
});

describe('publicar pelo botão', () => {
  it('usa os recursos criados pelo botão e mostra o código no fim', async () => {
    await deployPackage(build);
    expect(build.changes).toEqual(['d1', 'deploy']);
    expect(build.config).toMatchObject({
      name: 'correio',
      main: 'worker.js',
      no_bundle: true,
      assets: { directory: 'public', run_worker_first: ['/api/*'] },
      workers_dev: true,
      vars: {
        APP_URL: 'https://correio.ana.workers.dev',
        WORKER_NAME: 'correio',
        INSTALLED_BY: 'button',
      },
      d1_databases: [
        { database_name: 'correio', database_id: 'id-do-banco', migrations_dir: 'migrations' },
      ],
      r2_buckets: [{ bucket_name: 'correio-raw' }, { bucket_name: 'correio-backup' }],
      queues: {
        producers: [
          { queue: 'correio-inbound' },
          { queue: 'correio-outbound' },
          { queue: 'correio-backup' },
        ],
        consumers: [
          { queue: 'correio-inbound', dead_letter_queue: 'correio-inbound-failed' },
          { queue: 'correio-inbound-failed' },
          { queue: 'correio-outbound' },
          { queue: 'correio-outbound-events' },
          { queue: 'correio-backup' },
        ],
      },
    });
    expect(build.config).not.toHaveProperty('routes');
    expect(build.printed).toContain(build.secrets?.SETUP_CODE);
    expect(build.printed.trimEnd().split('\n').slice(-4).join()).toMatch(CODE);
    expect(build.printed).not.toContain(build.secrets?.ENCRYPTION_KEY);
    expect(build.printed).not.toContain(build.secrets?.PUSH_KEY);
  });

  it('nunca troca as chaves, e troca o código enquanto não há conta', async () => {
    await deployPackage(build);
    const first = { ...build.secrets };
    build.users = [];
    await deployPackage(build);
    expect(build.secrets?.ENCRYPTION_KEY).toBe(first.ENCRYPTION_KEY);
    expect(build.secrets?.PUSH_KEY).toBe(first.PUSH_KEY);
    expect(build.secrets?.SETUP_CODE).not.toBe(first.SETUP_CODE);
  });

  it('não cria nem mostra código depois da primeira conta', async () => {
    await deployPackage(build);
    const first = { ...build.secrets };
    build.users = [{ 1: 1 }];
    build.printed = '';
    await deployPackage(build);
    expect(build.secrets).toEqual(first);
    expect(build.printed).not.toMatch(CODE);
  });

  it('não assume o banco de outra instalação', async () => {
    build.users = [{ 1: 1 }];
    await expect(deployPackage(build)).rejects.toThrow('já é de outra instalação');
    expect(build.changes).toEqual([]);
  });

  it('para se não der para saber quais chaves já existem', async () => {
    build.listing = fail('fetch failed');
    await expect(deployPackage(build)).rejects.toThrow('fetch failed');
    expect(build.changes).toEqual([]);
  });

  it('procura o banco pelo nome se o id não foi preenchido', async () => {
    build.source = TEMPLATE.replaceAll('"andoriko', '"correio');
    await deployPackage(build);
    expect(build.config).toMatchObject({ d1_databases: [{ database_id: 'id-achado' }] });
  });

  it('publica só no endereço próprio', async () => {
    build.withDomain(' Mail.example.com ');
    await deployPackage(build);
    expect(build.config).toMatchObject({
      workers_dev: false,
      routes: [{ pattern: 'mail.example.com', custom_domain: true }],
      vars: { APP_URL: 'https://mail.example.com' },
    });
  });

  it.each([
    ['outro Worker atende nele', { owner: 'site', taken: true }],
    ['ele já tem um registro', { owner: undefined, taken: true }],
  ])('não toma um endereço quando %s', async (_, state) => {
    build.withDomain('mail.example.com');
    Object.assign(build, state);
    await expect(deployPackage(build)).rejects.toThrow('mail.example.com já é usado');
    expect(build.changes).toEqual([]);
  });

  it('continua no endereço que já é desta instalação', async () => {
    build.withDomain('mail.example.com');
    Object.assign(build, { owner: 'correio', taken: true });
    await deployPackage(build);
    expect(build.changes).toEqual(['d1', 'deploy']);
  });

  it.each([
    ['vars.APP_DOMAIN', '"APP_DOMAIN": "workers.dev"', '"APP_DOMAIN": "https://x"'],
    ['queues.producers.OUTBOUND', '"correio-outbound"', '"saida"'],
    ['r2_buckets.RAW', '"RAW"', '"OUTRO"'],
  ])('recusa %s inválido antes de alterar algo', async (field, from, to) => {
    build.source = build.source.replace(from, to);
    await expect(deployPackage(build)).rejects.toThrow(field);
    expect(build.changes).toEqual([]);
  });
});
