/**
 * Leitura do banco inteiro, em partes. O SQL é montado só com os nomes fixos deste arquivo.
 */
export interface BackupRow {
  table: string;
  row: Record<string, unknown>;
}

/** Vão junto com a mensagem, no mesmo lote: uma mensagem nunca é copiada pela metade. */
const MESSAGE_TABLES = ['message_recipients', 'message_references', 'attachments', 'outbox'];

/** As demais, com as linhas lidas por vez. As que guardam texto longo vão em lotes menores. */
export const TABLES = [
  { name: 'settings', limit: 500 },
  { name: 'users', limit: 500 },
  { name: 'passkeys', limit: 500 },
  { name: 'mailboxes', limit: 500 },
  { name: 'mailbox_members', limit: 50 },
  { name: 'addresses', limit: 500 },
  { name: 'trusted_senders', limit: 500 },
  { name: 'spam_lessons', limit: 500 },
  { name: 'filters', limit: 100 },
  { name: 'blocked_senders', limit: 500 },
  { name: 'suppressed_addresses', limit: 500 },
  { name: 'drafts', limit: 10 },
  { name: 'draft_attachments', limit: 500 },
  { name: 'shared_files', limit: 500 },
  { name: 'inbound_deliveries', limit: 1_000 },
  { name: 'audit_log', limit: 1_000 },
] as const;

/** Tudo o que uma cópia pode ter. A restauração recusa o resto. */
export const COPIED_TABLES: readonly string[] = [
  'messages',
  ...MESSAGE_TABLES,
  ...TABLES.map(({ name }) => name),
];

/**
 * Ficam de fora: o que só vale agora (sessões, links, tentativas, avisos), o que se refaz (a busca
 * e o próprio registro dos backups) e o que não abre sem a `ENCRYPTION_KEY`.
 */
export const SKIPPED_TABLES = [
  'sessions',
  'push_devices',
  'passkey_challenges',
  'access_attempts',
  'email_links',
  'invites',
  'message_search',
  'backups',
  'backup_parts',
  'backup_files',
  'removed_files',
  'totp_secrets',
  'recovery_codes',
  'send_providers',
];

const MESSAGE_LIMIT = 200;
/** Caracteres de texto por parte, para caber na memória do Worker. */
const TEXT_LIMIT = 4_000_000;

/** Mensagens depois de `after`, pela ordem de chegada. Sem linhas, acabou. */
export async function readMessages(
  database: D1Database,
  after: number,
): Promise<{ rows: BackupRow[]; messages: number; last: number }> {
  const { results: sizes } = await database
    .prepare('SELECT seq, length(text) AS size FROM messages WHERE seq > ? ORDER BY seq LIMIT ?')
    .bind(after, MESSAGE_LIMIT)
    .all<{ seq: number; size: number }>();
  let last = after;
  let total = 0;
  for (const { seq, size } of sizes) {
    total += size;
    if (last !== after && total > TEXT_LIMIT) break;
    last = seq;
  }
  if (last === after) return { rows: [], messages: 0, last };

  const range = 'm.seq > ? AND m.seq <= ? ORDER BY m.seq';
  const [messages, ...children] = await database.batch<Record<string, unknown>>([
    database.prepare(`SELECT m.* FROM messages m WHERE ${range}`).bind(after, last),
    ...MESSAGE_TABLES.map((table) =>
      database
        .prepare(`SELECT c.* FROM ${table} c JOIN messages m ON m.id = c.message_id WHERE ${range}`)
        .bind(after, last),
    ),
  ]);
  const rows = (messages?.results ?? []).map((row) => ({ table: 'messages', row }));
  return {
    rows: [
      ...rows,
      ...children.flatMap(({ results }, index) =>
        results.map((row) => ({ table: MESSAGE_TABLES[index] ?? '', row })),
      ),
    ],
    messages: rows.length,
    last,
  };
}

/** Linhas de uma tabela depois de `after`. `last` vem vazio quando a tabela acabou. */
export async function readTable(
  database: D1Database,
  { name, limit }: (typeof TABLES)[number],
  after: number,
): Promise<{ rows: BackupRow[]; last: number | undefined }> {
  // O token do Cloudflare está cifrado, e sem a chave não serve para nada.
  const filter = name === 'settings' ? "AND key <> 'cloudflare_token'" : '';
  const { results } = await database
    .prepare(
      `SELECT rowid AS backup_rowid, * FROM ${name}
       WHERE rowid > ? ${filter} ORDER BY rowid LIMIT ?`,
    )
    .bind(after, limit)
    .all<Record<string, unknown> & { backup_rowid: number }>();
  return {
    rows: results.map((result) => {
      const row: Record<string, unknown> = { ...result };
      delete row.backup_rowid;
      return { table: name, row };
    }),
    last: results.length === limit ? results.at(-1)?.backup_rowid : undefined,
  };
}

/** Versão do schema: a restauração recusa a que não conhece. */
export async function readSchemaVersion(database: D1Database): Promise<string> {
  const name = await database
    .prepare('SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1')
    .first<string>('name');
  if (name === null) throw new Error('Banco sem migrations');
  return name;
}
