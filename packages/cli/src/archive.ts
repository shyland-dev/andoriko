import { createHash } from 'node:crypto';
import { open, type FileHandle } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const BLOCK = 512;

/** O arquivo não é um backup, está cortado ou foi alterado. */
export class ArchiveError extends Error {}

export interface Manifest {
  format: number;
  id: string;
  schema: string;
  startedAt: number;
  messages: number;
  files: number;
  bytes: number;
  parts: { name: string; rows: number; size: number; sha256: string }[];
}
export interface ArchiveFile {
  key: string;
  /** MD5 do conteúdo. */
  etag: string;
  size: number;
}

/** O que cada parte grava depende do que as anteriores gravaram. */
const TABLE_ORDER = [
  'settings',
  'users',
  'passkeys',
  'mailboxes',
  'mailbox_members',
  'addresses',
  'trusted_senders',
  'spam_lessons',
  'filters',
  'blocked_senders',
  'suppressed_addresses',
  'messages',
  'drafts',
  'draft_attachments',
  'shared_files',
  'inbound_deliveries',
  'audit_log',
];

const hash = (algorithm: string, content: Buffer) =>
  createHash(algorithm).update(content).digest('hex');

/** Um backup baixado. Só o índice fica na memória. */
export class Archive {
  private readonly handle: FileHandle;
  private readonly entries: Map<string, { offset: number; size: number }>;

  private constructor(handle: FileHandle, entries: Archive['entries']) {
    this.handle = handle;
    this.entries = entries;
  }

  static async open(path: string): Promise<Archive> {
    const handle = await open(path).catch(() => {
      throw new ArchiveError(path);
    });
    const entries: Archive['entries'] = new Map();
    const { size: total } = await handle.stat();
    const header = Buffer.alloc(BLOCK);
    for (let offset = 0; offset + BLOCK <= total;) {
      await handle.read(header, 0, BLOCK, offset);
      if (header[0] === 0) break;
      const name = header.toString('utf8', 0, 100).replace(/\0.*$/s, '');
      const size = Number.parseInt(header.toString('ascii', 124, 136), 8);
      const isTar = header.toString('ascii', 257, 262) === 'ustar';
      if (!isTar || !Number.isSafeInteger(size) || offset + BLOCK + size > total) {
        await handle.close();
        throw new ArchiveError(path);
      }
      entries.set(name, { offset: offset + BLOCK, size });
      offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    }
    return new Archive(handle, entries);
  }

  close(): Promise<void> {
    return this.handle.close();
  }

  async read(name: string): Promise<Buffer> {
    const entry = this.entries.get(name);
    if (entry === undefined) throw new ArchiveError(name);
    const content = Buffer.alloc(entry.size);
    const { bytesRead } = await this.handle.read(content, 0, entry.size, entry.offset);
    if (bytesRead !== entry.size) throw new ArchiveError(name);
    return content;
  }

  /** Ele é o último do arquivo: um download cortado fica sem. */
  async readManifest(): Promise<Manifest> {
    try {
      return JSON.parse((await this.read('manifest.json')).toString()) as Manifest;
    } catch {
      throw new ArchiveError('manifest.json');
    }
  }

  /** Lê tudo antes de mexer na instalação. Devolve as partes na ordem de gravar, e os arquivos. */
  async verify({ parts }: Manifest): Promise<{ parts: string[]; files: ArchiveFile[] }> {
    const files: ArchiveFile[] = [];
    const data: { name: string; order: number }[] = [];
    for (const { name, sha256 } of parts) {
      const content = await this.read(`parts/${name}`);
      if (hash('sha256', content) !== sha256) throw new ArchiveError(name);
      const lines = gunzipSync(content).toString().split('\n');
      if (name.includes('-files-')) {
        for (const line of lines) if (line !== '') files.push(JSON.parse(line) as ArchiveFile);
        continue;
      }
      const { table } = JSON.parse(lines[0] ?? '{}') as { table?: string };
      const order = TABLE_ORDER.indexOf(table ?? '');
      if (order === -1) throw new ArchiveError(name);
      data.push({ name, order });
    }
    for (const { key, etag } of files) {
      if (hash('md5', await this.read(`files/${key}`)) !== etag) throw new ArchiveError(key);
    }
    // A ordenação mantém a sequência das partes de uma mesma tabela.
    data.sort((first, second) => first.order - second.order);
    return { parts: data.map(({ name }) => name), files };
  }
}
