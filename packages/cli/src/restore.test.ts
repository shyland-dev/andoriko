import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { messagesFor } from './messages.ts';
import { restoreBackup } from './restore.ts';

const URL_BASE = 'https://mail.example.com/api/restore';
const messages = messagesFor('pt-BR');
const hash = (algorithm: string, content: Buffer) =>
  createHash(algorithm).update(content).digest('hex');

function tar(entries: [string, Buffer][]): Buffer {
  const blocks = entries.flatMap(([name, content]) => {
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write(content.length.toString(8).padStart(11, '0'), 124);
    header.write('ustar\0', 257);
    return [header, content, Buffer.alloc((512 - (content.length % 512)) % 512)];
  });
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

const lines = (rows: unknown[]) => gzipSync(rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
const FILE = Buffer.from('Subject: Oi');
const KEY = 'inbound/a.eml';

function makeBackup({ file = FILE, table = 'messages' } = {}): [string, Buffer][] {
  const parts: [string, Buffer][] = [
    ['00000000-data-a.jsonl.gz', lines([{ table, row: { id: 'm' } }])],
    ['00000001-data-b.jsonl.gz', lines([{ table: 'users', row: { id: 'u' } }])],
    ['00000002-files-c.jsonl.gz', lines([{ key: KEY, etag: hash('md5', FILE), size: 11 }])],
  ];
  const manifest = {
    format: 1,
    id: 'copia',
    schema: '0025_backup.sql',
    startedAt: 1,
    messages: 3,
    files: 1,
    bytes: 11,
    parts: parts.map(([name, content]) => ({
      name,
      rows: 1,
      size: content.length,
      sha256: hash('sha256', content),
    })),
  };
  return [
    ...parts.map(([name, content]): [string, Buffer] => [`parts/${name}`, content]),
    [`files/${KEY}`, file],
    ['manifest.json', Buffer.from(JSON.stringify(manifest))],
  ];
}

let folder: string;
let printed: string;
let calls: { method: string; path: string; body: unknown; headers: Headers }[];
/** Respostas fora do comum, na ordem em que o caminho é pedido. */
let replies: Record<string, (Response | Error)[]>;

const answer = (path: string) => {
  if (path === '') return Response.json({ token: 'segredo' });
  return path === '/finish' ? Response.json({ messages: 2, files: 1 }) : new Response(null);
};
const refuse = (status: number, code: string) => Response.json({ error: { code } }, { status });

async function restore(content: Buffer, answers = ['s', ' CODIGO ']) {
  const file = path.join(folder, 'backup.tar');
  await writeFile(file, content);
  await restoreBackup(
    {
      messages,
      ask: () => Promise.resolve(answers.shift() ?? ''),
      print: (text) => {
        printed += `${text}\n`;
      },
      readInstalledConfig: () => undefined,
      wait: () => Promise.resolve(),
      fetch: (input, init) => {
        const target = (input as string).replace(URL_BASE, '');
        calls.push({
          method: init?.method ?? 'GET',
          path: target,
          body: init?.body,
          headers: new Headers(init?.headers),
        });
        const reply = replies[target]?.shift() ?? answer(target);
        return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
      },
    },
    { file, domain: 'mail.example.com', name: 'andoriko' },
  );
}

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'andoriko-'));
  [printed, calls, replies] = ['', [], {}];
});
afterEach(() => rm(folder, { recursive: true }));

describe('restoreBackup', () => {
  it('confere, envia na ordem das tabelas e avisa o que foi descartado', async () => {
    await restore(tar(makeBackup()));
    const md5 = hash('md5', FILE);
    expect(calls.map(({ method, path: target }) => `${method} ${target}`)).toEqual([
      'POST ',
      'PUT /parts',
      'PUT /parts',
      `PUT /files?key=inbound%2Fa.eml&md5=${md5}`,
      'POST /finish',
    ]);
    const [begun, users, , file] = calls;
    expect(JSON.parse(begun?.body as string)).toEqual({
      code: 'CODIGO',
      manifest: {
        format: 1,
        id: 'copia',
        schema: '0025_backup.sql',
        startedAt: 1,
        messages: 3,
        files: 1,
      },
    });
    expect(begun?.headers.get('Origin')).toBe('https://mail.example.com');
    expect(Buffer.from(users?.body as Uint8Array)).toEqual(makeBackup()[1]?.[1]);
    expect(users?.headers.get('Andoriko-Restore-Token')).toBe('segredo');
    expect(Buffer.from(file?.body as Uint8Array)).toEqual(FILE);
    expect(printed).toContain(messages.restore.done(2));
    expect(printed).toContain(messages.restore.discarded(1));
    expect(printed).not.toContain('CODIGO');
  });

  it.each([
    ['cortado', tar(makeBackup()).subarray(0, 2_000)],
    ['sem manifesto', tar(makeBackup().slice(0, -1))],
    ['com um arquivo trocado', tar(makeBackup({ file: Buffer.from('Subject: Ei') }))],
    ['com uma tabela desconhecida', tar(makeBackup({ table: 'outra' }))],
    [
      'com uma parte trocada',
      tar(makeBackup().map(([name, body], index) => [name, index === 0 ? lines([1]) : body])),
    ],
    ['que não é um backup', Buffer.from('oi'.repeat(600))],
    ['vazio', Buffer.alloc(0)],
  ])('recusa um arquivo %s sem falar com a instalação', async (_case, content) => {
    await expect(restore(content)).rejects.toThrow('Nada foi gravado');
    expect(calls).toEqual([]);
  });

  it('aceita toda tabela que o Worker põe em uma cópia', async () => {
    const source = '../../../apps/worker/src/modules/backup/backup-data.repository.ts';
    const code = await readFile(new URL(source, import.meta.url), 'utf8');
    const tables = Array.from(code.matchAll(/\{ name: '(\w+)', limit/g), ([, name]) => name);
    expect(tables).toContain('users');
    for (const table of tables) {
      calls = [];
      await restore(tar(makeBackup({ table })));
      expect(calls.at(-1)?.path, table).toBe('/finish');
    }
  });

  it('não faz nada sem a confirmação', async () => {
    await restore(tar(makeBackup()), ['n']);
    expect(calls).toEqual([]);
    expect(printed).toContain(messages.cancelled);
  });

  it('tenta de novo o que caiu e para com o motivo quando a instalação recusa', async () => {
    replies = { '/parts': [new Error('rede'), refuse(503, 'x')] };
    await restore(tar(makeBackup()));
    expect(calls.filter(({ path: target }) => target === '/parts')).toHaveLength(4);

    calls = [];
    replies = { '': [refuse(409, 'installation_not_empty')] };
    await expect(restore(tar(makeBackup()))).rejects.toThrow(messages.restore.notEmpty);
    expect(calls).toHaveLength(1);

    replies = { '/parts': Array.from({ length: 5 }, () => new Error('rede')) };
    await expect(restore(tar(makeBackup()))).rejects.toThrow('sem resposta');
  });
});
