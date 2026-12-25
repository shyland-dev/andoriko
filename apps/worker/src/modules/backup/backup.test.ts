import { backupListSchema, type Backup } from '@andoriko/contracts';
import { createMessageBatch, getQueueResult, createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import worker from '../../index';
import { rawKeyOf } from '../inbound/inbound.service';
import { SKIPPED_TABLES, TABLES } from './backup-data.repository';
import type { BackupJob } from './backup.service';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let owner: string;
/** O que foi para a fila e ainda não rodou. Nada roda sozinho aqui. */
let queued: BackupJob[];
let bindings: typeof env;

async function list(): Promise<Backup[]> {
  const response = await call('GET', '/api/backups', { cookie: owner });
  return backupListSchema.parse(await response.json()).backups;
}

function takeJob(): BackupJob {
  const job = queued.shift();
  if (job === undefined) throw new Error('Nada na fila');
  return job;
}

async function deliver(job: BackupJob, attempts = 1, target = bindings) {
  const batch = createMessageBatch('andoriko-backup', [
    { id: 'aviso', timestamp: new Date(), attempts, body: job },
  ]);
  await worker.queue(batch, target);
  return getQueueResult(batch, createExecutionContext());
}

const tick = (now: number) =>
  worker.scheduled({ scheduledTime: now, cron: '', noRetry: () => undefined }, bindings);

/** Roda o cron e tudo o que ele puser na fila. */
async function backUp(now: number): Promise<Backup> {
  await tick(now);
  while (queued.length > 0) await deliver(takeJob());
  const [latest] = await list();
  if (latest === undefined) throw new Error('Nenhum backup');
  return latest;
}

async function readLines(key: string): Promise<Record<string, unknown>[]> {
  const object = await env.BACKUP.get(key);
  if (object === null) throw new Error(`Não existe: ${key}`);
  const text = await new Response(object.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return text
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

const keysOf = async (bucket: R2Bucket, prefix = '') =>
  (await bucket.list({ prefix })).objects.map(({ key }) => key);

interface Manifest {
  format: number;
  schema: string;
  messages: number;
  files: number;
  parts: { name: string; rows: number; sha256: string }[];
}
const readManifest = async ({ id }: Backup) =>
  (await env.BACKUP.get(`backups/${id}/manifest.json`))?.json<Manifest>();

beforeEach(async () => {
  await resetDatabase();
  for (const bucket of [env.RAW, env.BACKUP]) {
    const keys = await keysOf(bucket);
    if (keys.length > 0) await bucket.delete(keys);
  }
  queued = [];
  bindings = {
    ...env,
    BACKUPS: {
      ...env.BACKUPS,
      send: (job: BackupJob) => {
        queued.push(job);
        return Promise.resolve({ metadata: { metrics: {} } });
      },
    } as unknown as typeof env.BACKUPS,
  };
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Contato', 1)");
  await run("INSERT INTO addresses VALUES ('contato@example.com', 'm1')");
});

describe('backup', () => {
  it('conhece todas as tabelas do banco', async () => {
    const { results } = await env.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'
         AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE 'message\\_search\\_%' ESCAPE '\\'
         AND name <> 'd1_migrations'`,
    ).all<{ name: string }>();
    const known = [
      ...TABLES.map(({ name }) => name),
      ...SKIPPED_TABLES,
      'messages',
      'message_recipients',
      'message_references',
      'attachments',
      'outbox',
    ];
    expect(results.map(({ name }) => name).sort()).toEqual(known.sort());
  });

  it('leva mensagens, caixas, pessoas e arquivos, e nenhum segredo cifrado', async () => {
    const first = await receive(mail({ id: 'a@example.org', subject: 'Primeira' }));
    await receive(mail({ id: 'b@example.org', subject: 'Segunda' }));
    await run("INSERT INTO settings VALUES ('cloudflare_token', '\"cifrado\"', 1)");
    await run("INSERT INTO settings VALUES ('outra', '1', 1)");

    const backup = await backUp(NOW);
    expect(backup).toMatchObject({
      status: 'complete',
      trigger: 'automatic',
      messages: 2,
      damaged: 0,
    });
    const manifest = await readManifest(backup);
    expect(manifest).toMatchObject({ format: 1, messages: 2, files: backup.files });
    expect(manifest?.schema).toBe(env.MIGRATIONS.at(-1)?.name);

    const parts = manifest?.parts ?? [];
    const lines = (
      await Promise.all(parts.map(({ name }) => readLines(`backups/${backup.id}/${name}`)))
    ).flat();
    expect(lines).toHaveLength(parts.reduce((total, { rows }) => total + rows, 0));
    const rowsOf = (table: string) =>
      lines.filter((line) => line.table === table).map(({ row }) => row as Record<string, unknown>);
    expect(rowsOf('messages').map(({ subject }) => subject)).toEqual(['Primeira', 'Segunda']);
    expect(rowsOf('message_recipients')).toHaveLength(4);
    expect(rowsOf('users')).toHaveLength(1);
    expect(rowsOf('settings')).toEqual([{ key: 'outra', value: '1', updated_at: 1 }]);
    expect(rowsOf('sessions')).toEqual([]);

    const files = lines.filter(({ key }) => key !== undefined).map(({ key }) => key);
    expect(files).toEqual(await keysOf(env.RAW));
    const copy = await env.BACKUP.get(`files/${rawKeyOf(first)}`);
    const original = await env.RAW.get(rawKeyOf(first));
    expect(await copy?.text()).toContain('Subject: Primeira');
    expect(copy?.size).toBe(original?.size);
    expect(copy?.customMetadata).toEqual(original?.customMetadata);
  });

  it('continua de onde parou e não copia de novo o que já tem', async () => {
    await receive(mail({ id: 'a@example.org' }));
    await backUp(NOW);
    const get = vi.fn((key: string) => env.RAW.get(key));
    bindings.RAW = { get, list: (options: R2ListOptions) => env.RAW.list(options) } as never;
    await receive(mail({ id: 'b@example.org' }));

    const second = await backUp(NOW + DAY);
    expect(second).toMatchObject({ status: 'complete', messages: 2 });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('um aviso repetido não faz nada', async () => {
    await tick(NOW);
    const job = takeJob();
    await deliver(job);
    const [before] = await list();
    const parts = await keysOf(env.BACKUP);
    await deliver(job);
    expect(await list()).toEqual([before]);
    expect(await keysOf(env.BACKUP)).toEqual(parts);
  });

  it('aponta um arquivo trocado e um faltando, e o seguinte conserta', async () => {
    const [first, second] = [
      await receive(mail({ id: 'a@example.org' })),
      await receive(mail({ id: 'b@example.org' })),
    ];
    await backUp(NOW);
    await env.BACKUP.put(`files/${rawKeyOf(first)}`, 'outra coisa');
    await env.BACKUP.delete(`files/${rawKeyOf(second)}`);

    const failed = await backUp(NOW + DAY);
    expect(failed).toMatchObject({ status: 'failed', failure: 'damaged', damaged: 2 });
    expect(await readManifest(failed)).toBeUndefined();
    expect(await backUp(NOW + DAY + 7 * HOUR)).toMatchObject({ status: 'complete', damaged: 0 });
    expect(await (await env.BACKUP.get(`files/${rawKeyOf(first)}`))?.text()).toContain('Subject');
  });

  it('aponta um arquivo de dados estragado', async () => {
    await receive(mail());
    const put = (key: string, value: ArrayBuffer | ReadableStream, options?: R2PutOptions) =>
      env.BACKUP.put(key, key.includes('-data-') ? 'estragado' : value, options);
    bindings.BACKUP = {
      put,
      get: (key: string) => env.BACKUP.get(key),
      list: (options: R2ListOptions) => env.BACKUP.list(options),
      delete: (keys: string | string[]) => env.BACKUP.delete(keys),
    } as never;
    const backup = await backUp(NOW);
    expect(backup).toMatchObject({ status: 'failed', failure: 'damaged' });
    expect(backup.damaged).toBeGreaterThan(0);
  });

  it('se o R2 falha, tenta de novo e só então desiste, sem parecer boa', async () => {
    await receive(mail());
    bindings.BACKUP = { ...bindings.BACKUP, put: () => Promise.reject(new Error('R2')) };
    await tick(NOW);
    const job = takeJob();
    expect((await deliver(job)).retryMessages).toHaveLength(1);
    expect((await list())[0]).toMatchObject({ status: 'running' });

    expect((await deliver(job, 5)).explicitAcks).toHaveLength(1);
    expect((await list())[0]).toMatchObject({ status: 'failed', failure: 'error' });
    expect(await keysOf(env.BACKUP)).toEqual([]);
    const { results } = await env.DB.prepare(
      "SELECT actor_name, event FROM audit_log WHERE event LIKE '%backup%'",
    ).all();
    expect(results).toEqual([
      { actor_name: 'Andoriko', event: '{"kind":"backup_failed","failure":"error"}' },
    ]);
  });

  it('a que parou no meio vira falha e perde os dados', async () => {
    await receive(mail());
    await tick(NOW);
    const [backup] = await list();
    await env.BACKUP.put(`backups/${backup?.id ?? ''}/00000000-data-x.jsonl.gz`, 'x');
    await run("INSERT INTO backup_parts SELECT id, 'x', 1, 1, 'x' FROM backups");
    await run('UPDATE backups SET changed_at = ?', NOW - 2 * HOUR);
    await tick(NOW);
    expect((await list())[0]).toMatchObject({ status: 'failed', failure: 'interrupted' });
    queued = [];
    await tick(NOW + HOUR);
    expect(queued).toEqual([]);
    expect(await keysOf(env.BACKUP, 'backups/')).toEqual([]);
  });

  it('faz uma por dia, e nenhuma sem conta criada', async () => {
    expect(await backUp(NOW)).toMatchObject({ status: 'complete' });
    await tick(NOW + DAY - HOUR);
    expect(queued).toEqual([]);
    await tick(NOW + DAY);
    expect(queued).toHaveLength(1);

    await resetDatabase();
    queued = [];
    await tick(NOW + 3 * DAY);
    expect(queued).toEqual([]);
  });

  it('apaga as vencidas e os arquivos que ninguém mais usa, mas nunca a última boa', async () => {
    const id = await receive(mail());
    const first = await backUp(NOW);
    await tick(NOW + 30 * DAY);
    queued = [];
    expect((await list()).map((backup) => backup.id)).toContain(first.id);
    expect(await readManifest(first)).toBeDefined();
    await run("DELETE FROM backups WHERE status = 'running'");

    await env.RAW.delete(rawKeyOf(id));
    const second = await backUp(NOW + 30 * DAY);
    expect(await keysOf(env.BACKUP, 'files/')).toEqual([`files/${rawKeyOf(id)}`]);
    await run('UPDATE backups SET started_at = ? WHERE id = ?', NOW + 30 * DAY, second.id);
    await tick(NOW + 30 * DAY + HOUR);
    expect((await list()).map((backup) => backup.id)).toEqual([second.id]);
    expect(await keysOf(env.BACKUP, 'files/')).toEqual([]);
    expect(await keysOf(env.BACKUP, `backups/${first.id}/`)).toEqual([]);
  });

  it('pedir pela tela começa uma só, registrada em nome de quem pediu', async () => {
    const ask = () => call('POST', '/api/backups', { cookie: owner });
    expect((await Promise.all([ask(), ask()])).map(({ status }) => status)).toEqual([204, 204]);
    await vi.waitFor(async () => {
      expect(await list()).toMatchObject([{ status: 'complete', trigger: 'manual' }]);
    }, 10_000);
    const { results } = await env.DB.prepare(
      "SELECT actor_name FROM audit_log WHERE event LIKE '%backup_requested%'",
    ).all();
    expect(results).toEqual([{ actor_name: 'Ana' }]);
  });
});
