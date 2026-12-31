import { backupListSchema, RESTORE_TOKEN_HEADER, type Backup } from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  ORIGIN,
  OWNER,
  resetDatabase,
  SETUP,
  signIn,
} from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { sendPicture } from '../../../test/picture';
import { newId } from '../../ids';
import worker from '../../index';
import { rawKeyOf } from '../inbound/inbound.service';
import { removeExpiredMessages } from '../retention/remove-expired-messages';

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();
const count = (table: string) =>
  env.DB.prepare(`SELECT count(*) AS total FROM ${table}`).first<number>('total');

let owner: string;

type Entries = Map<string, Uint8Array<ArrayBuffer>>;
interface Manifest {
  format: number;
  id: string;
  schema: string;
  startedAt: number;
  messages: number;
  files: number;
}

function readTar(bytes: Uint8Array<ArrayBuffer>): Entries {
  const entries: Entries = new Map();
  const text = (start: number, end: number) =>
    new TextDecoder().decode(bytes.subarray(start, end)).replace(/\0.*$/s, '');
  for (let offset = 0; bytes[offset] !== 0;) {
    const size = Number.parseInt(text(offset + 124, offset + 136), 8);
    entries.set(text(offset, offset + 100), bytes.slice(offset + 512, offset + 512 + size));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

async function createBackup(): Promise<Backup> {
  await call('POST', '/api/backups', { cookie: owner });
  return vi.waitFor(async () => {
    const response = await call('GET', '/api/backups', { cookie: owner });
    const [backup] = backupListSchema.parse(await response.json()).backups;
    if (backup?.status !== 'complete') throw new Error('Ainda não terminou');
    return backup;
  }, 10_000);
}

const download = (method: string, { id }: Backup, cookie = owner) =>
  call(method, `/api/backups/${id}/download`, { cookie });

async function downloadBackup(): Promise<Entries> {
  const response = await download('GET', await createBackup());
  expect(response.status).toBe(200);
  return readTar(new Uint8Array(await response.arrayBuffer()));
}

async function emptyInstallation(): Promise<void> {
  await resetDatabase();
  await run('DELETE FROM settings');
  for (const bucket of [env.RAW, env.BACKUP]) {
    const { objects } = await bucket.list();
    if (objects.length > 0) await bucket.delete(objects.map(({ key }) => key));
  }
}

const manifestOf = (entries: Entries) =>
  JSON.parse(new TextDecoder().decode(entries.get('manifest.json'))) as Manifest;

async function begin(entries: Entries, changes: Partial<Manifest> = {}, code = SETUP.code) {
  const { format, id, schema, startedAt, messages, files } = manifestOf(entries);
  const manifest = { format, id, schema, startedAt, messages, files, ...changes };
  return call('POST', '/api/restore', { body: { code, manifest } });
}
const tokenOf = async (response: Response) => (await response.json<{ token: string }>()).token;

const send = (method: string, path: string, token: string, body: BodyInit | null = null) =>
  exports.default.fetch(`${ORIGIN}/api/restore${path}`, {
    method,
    headers: { Origin: ORIGIN, [RESTORE_TOKEN_HEADER]: token },
    body,
  });

async function gzip(rows: unknown[]): Promise<ArrayBuffer> {
  const text = rows.map((row) => JSON.stringify(row)).join('\n');
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function firstTable(content: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([content]).stream().pipeThrough(new DecompressionStream('gzip'));
  const [line = ''] = (await new Response(stream).text()).split('\n');
  return (JSON.parse(line) as { table: string }).table;
}

/** As mensagens dependem das outras tabelas, então vão por último, como na CLI. */
async function sendParts(entries: Entries, token: string): Promise<void> {
  const order = ['settings', 'users', 'passkeys', 'mailboxes', 'mailbox_members', 'addresses'];
  const parts: { rank: number; content: Uint8Array<ArrayBuffer> }[] = [];
  for (const [name, content] of entries) {
    if (!name.startsWith('parts/') || name.includes('-files-')) continue;
    const table = await firstTable(content);
    const last = table === 'messages' ? order.length : order.length + 1;
    parts.push({ rank: order.includes(table) ? order.indexOf(table) : last, content });
  }
  for (const { content } of parts.sort((first, second) => first.rank - second.rank)) {
    expect((await send('PUT', '/parts', token, content)).status).toBe(204);
  }
}

async function sendFile(key: string, content: Uint8Array<ArrayBuffer>, token: string) {
  const digest = await crypto.subtle.digest('MD5', content);
  const md5 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'));
  const query = new URLSearchParams({ key, md5: md5.join('') });
  return send('PUT', `/files?${query.toString()}`, token, content);
}

async function sendFiles(entries: Entries, token: string): Promise<void> {
  for (const [name, content] of entries) {
    if (!name.startsWith('files/')) continue;
    expect((await sendFile(name.slice('files/'.length), content, token)).status).toBe(204);
  }
}

beforeEach(async () => {
  await emptyInstallation();
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Contato', 1)");
  await run("INSERT INTO addresses VALUES ('contato@example.com', 'm1')");
  await run("INSERT INTO mailbox_members (mailbox_id, user_id) SELECT 'm1', id FROM users");
});

describe('baixar', () => {
  it('leva a cópia inteira, com o manifesto por último, e registra quem baixou', async () => {
    const id = await receive(mail());
    const entries = await downloadBackup();
    const names = [...entries.keys()];
    expect(names.at(-1)).toBe('manifest.json');
    expect(names).toContain(`files/${rawKeyOf(id)}`);
    expect(names.filter((name) => name.startsWith('files/'))).toHaveLength(
      manifestOf(entries).files,
    );
    const { results } = await env.DB.prepare(
      "SELECT actor_name FROM audit_log WHERE event LIKE '%backup_downloaded%'",
    ).all();
    expect(results).toEqual([{ actor_name: 'Ana' }]);
  });

  it('é só do dono, com a identidade confirmada', async () => {
    const backup = await createBackup();
    expect((await download('POST', backup)).status).toBe(204);
    await run('UPDATE sessions SET verified_at = 0');
    for (const method of ['GET', 'POST']) {
      expect((await download(method, backup)).status).toBe(403);
    }
    await run('UPDATE sessions SET verified_at = ?', Date.now());
    await run("UPDATE users SET role = 'admin'");
    for (const method of ['GET', 'POST']) {
      expect((await download(method, backup)).status).toBe(403);
    }
  });

  it('não entrega uma cópia que falhou nem uma que não existe', async () => {
    const backup = await createBackup();
    await run("UPDATE backups SET status = 'failed', failure = 'damaged'");
    expect((await download('GET', backup)).status).toBe(404);
    expect((await call('GET', '/api/backups/x/download', { cookie: owner })).status).toBe(404);
  });

  it('corta o arquivo se falta algo nele', async () => {
    const id = await receive(mail());
    const backup = await createBackup();
    await env.BACKUP.delete(`files/${rawKeyOf(id)}`);
    const response = await download('GET', backup);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });
});

describe('restaurar', () => {
  it('traz de volta mensagens, pessoas, arquivos e busca, e repetir não duplica', async () => {
    const id = await receive(mail({ id: 'a@example.org', subject: 'Proposta', body: 'Abacaxi' }));
    await receive(mail({ id: 'b@example.org', refs: '<a@example.org>', subject: 'Re: Proposta' }));
    const readAll = async () => ({
      messages: (await env.DB.prepare('SELECT * FROM messages ORDER BY id').all()).results,
      recipients: (await env.DB.prepare('SELECT * FROM message_recipients ORDER BY 1, 2, 3').all())
        .results,
      users: (await env.DB.prepare('SELECT id, email, role FROM users').all()).results,
      raw: await (await env.RAW.get(rawKeyOf(id)))?.text(),
      metadata: (await env.RAW.head(rawKeyOf(id)))?.customMetadata,
    });
    const before = await readAll();
    const entries = await downloadBackup();
    await emptyInstallation();

    const token = await tokenOf(await begin(entries));
    await sendParts(entries, token);
    const early = await send('POST', '/finish', token);
    expect([early.status, await errorCode(early)]).toEqual([409, 'files_missing']);
    await sendFiles(entries, token);

    // Cair no meio e começar de novo com o mesmo arquivo.
    const again = await tokenOf(await begin(entries));
    expect((await send('POST', '/finish', token)).status).toBe(401);
    await sendParts(entries, again);
    await sendFiles(entries, again);
    const finished = await send('POST', '/finish', again);
    expect(await finished.json()).toEqual({ messages: 2, files: manifestOf(entries).files });

    expect(await readAll()).toEqual(before);
    expect(await count('message_search')).toBe(2);
    const cookie = cookieOf(await signIn(OWNER.password));
    const found = await call('POST', '/api/messages/search', {
      cookie,
      body: { text: 'abacaxi', timeZone: 'America/Sao_Paulo', view: 'all' },
    });
    expect(found.status).toBe(200);
    expect(await found.text()).toContain('Proposta');
    expect((await send('POST', '/finish', again)).status).toBe(401);
    expect(await errorCode(await begin(entries))).toBe('installation_not_empty');
  });

  it('traz de volta a foto de cada pessoa e caixa, sem a que foi trocada', async () => {
    const mailbox = newId();
    await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Vendas', 1)", mailbox);
    for (const path of [
      '/api/account/picture',
      '/api/account/picture',
      `/api/managed-mailboxes/${mailbox}/picture`,
    ]) {
      expect((await sendPicture(path, owner)).status).toBe(200);
    }
    await removeExpiredMessages(env, Date.now());
    const readAll = async () => {
      const { results } = await env.DB.prepare(
        `SELECT picture FROM users UNION ALL
         SELECT picture FROM mailboxes WHERE picture IS NOT NULL`,
      ).all<{ picture: string }>();
      return Promise.all(
        results.map(async ({ picture }) => {
          const file = await env.RAW.get(`pictures/${picture}`);
          return [picture, file && new Uint8Array(await file.arrayBuffer())];
        }),
      );
    };
    const before = await readAll();
    expect(before).toHaveLength(2);
    const entries = await downloadBackup();
    expect([...entries.keys()].filter((name) => name.startsWith('files/pictures/'))).toHaveLength(
      2,
    );
    await emptyInstallation();

    const token = await tokenOf(await begin(entries));
    await sendParts(entries, token);
    await sendFiles(entries, token);
    expect((await send('POST', '/finish', token)).status).toBe(200);
    expect(await readAll()).toEqual(before);
    const cookie = cookieOf(await signIn(OWNER.password));
    const picture = String(before[0]?.[0]);
    expect((await call('GET', `/api/pictures/${picture}`, { cookie })).status).toBe(200);
  });

  it('recusa código errado, outra versão e instalação com dados', async () => {
    const entries = await downloadBackup();
    expect(await errorCode(await begin(entries))).toBe('installation_not_empty');
    await emptyInstallation();
    expect(await errorCode(await begin(entries, {}, 'outro codigo de uso unico'))).toBe(
      'invalid_setup_code',
    );
    expect(await errorCode(await begin(entries, { schema: '0001_antiga.sql' }))).toBe(
      'backup_incompatible',
    );
    expect(await errorCode(await begin(entries, { format: 2 }))).toBe('backup_incompatible');
    expect(await count('settings')).toBe(0);
  });

  it('sem o token do começo, nada entra', async () => {
    for (const [method, path] of [
      ['PUT', '/parts'],
      ['PUT', '/files?key=inbound/a.eml&md5=0'],
      ['POST', '/finish'],
    ] as const) {
      expect((await send(method, path, 'inventado', method === 'PUT' ? 'x' : null)).status).toBe(
        401,
      );
    }
  });

  it('enquanto anda, ninguém cria a conta, outra cópia não entra e o cron espera', async () => {
    const entries = await downloadBackup();
    await emptyInstallation();
    const token = await tokenOf(await begin(entries));
    expect((await call('POST', '/api/setup', { body: SETUP })).ok).toBe(false);
    const other = await begin(entries, { id: '019b4d5e-0001-7000-8000-000000000001' });
    expect(await errorCode(other)).toBe('installation_not_empty');

    const list = vi.fn(() => Promise.reject(new Error('Não devia listar')));
    const bindings = { ...env, RAW: { list } as unknown as R2Bucket };
    await sendParts(entries, token);
    const now = Date.now();
    await worker.scheduled({ scheduledTime: now, cron: '', noRetry: () => undefined }, bindings);
    expect(list).not.toHaveBeenCalled();
    expect(await count('backups')).toBe(0);
  });

  it('recusa parte e arquivo estranhos sem gravar nada', async () => {
    const entries = await downloadBackup();
    await emptyInstallation();
    const token = await tokenOf(await begin(entries));
    const user = { id: 'u', email: 'x@example.com' };
    for (const rows of [
      [{ table: 'sessions', row: { id: 'x' } }],
      [{ table: 'sqlite_master', row: { name: 'x' } }],
      [{ table: 'users', row: { ...user, 'id") --': 'x' } }],
      [{ table: 'users', row: user, extra: 1 }],
    ]) {
      expect((await send('PUT', '/parts', token, await gzip(rows))).status).toBe(400);
    }
    expect((await send('PUT', '/parts', token, 'sem gzip')).status).toBe(400);
    expect(await count('users')).toBe(0);

    const md5 = '0'.repeat(32);
    for (const key of ['outra/a', 'inbound/', 'inbound/a b']) {
      const query = new URLSearchParams({ key, md5 });
      expect((await send('PUT', `/files?${query.toString()}`, token, 'x')).status).toBe(400);
    }
    expect((await send('PUT', `/files?key=inbound/a.eml&md5=${md5}`, token, 'x')).ok).toBe(false);
    expect((await env.RAW.list()).objects).toEqual([]);
  });

  it('descarta o que aponta para algo que não veio, e guarda mensagem muito grande', async () => {
    const [kept, lost] = [
      await receive(mail({ id: 'a@example.org' })),
      await receive(mail({ id: 'b@example.org' })),
    ];
    const text = 'ação '.repeat(150_000);
    await run('UPDATE messages SET text = ? WHERE id = ?', text, kept);
    const { results } = await env.DB.prepare('SELECT * FROM messages ORDER BY seq').all();
    const entries = await downloadBackup();
    await emptyInstallation();
    const token = await tokenOf(await begin(entries));
    await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Contato', 1)");

    const rows = results.map((row) => ({
      table: 'messages',
      row: row.id === lost ? { ...row, mailbox_id: 'apagada' } : row,
    }));
    expect((await send('PUT', '/parts', token, await gzip(rows))).status).toBe(204);
    const stored = await env.DB.prepare('SELECT id, text FROM messages').all();
    expect(stored.results).toEqual([{ id: kept, text }]);
  });

  it('uma mensagem agendada volta como não enviada, para não sair duas vezes', async () => {
    const id = await receive(mail());
    await run(
      "INSERT INTO outbox (message_id, status, send_at, changed_at) VALUES (?, 'scheduled', ?, 1)",
      id,
      Date.now() + 60 * 60_000,
    );
    const entries = await downloadBackup();
    await emptyInstallation();
    const token = await tokenOf(await begin(entries));
    await sendParts(entries, token);
    await sendFiles(entries, token);
    expect((await send('POST', '/finish', token)).status).toBe(200);
    expect(await env.DB.prepare('SELECT status FROM outbox').first('status')).toBe('failed');
  });
});
