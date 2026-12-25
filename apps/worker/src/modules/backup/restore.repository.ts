import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import * as z from 'zod';

import { settings } from '../../db/schema';
import { activityRecord, SYSTEM } from '../audit/audit.repository';
import { COPIED_TABLES, type BackupRow } from './backup-data.repository';

const RESTORE_KEY = 'restore';
/** Um parâmetro do D1 vai até 2 MB, e cada caractere pode ocupar 3 bytes. */
const MAX_JSON = 500_000;

const restoreSchema = z.strictObject({
  backupId: z.string(),
  startedAt: z.int(),
  messages: z.int(),
  files: z.int(),
  tokenHash: z.string(),
  begunAt: z.int(),
});
/** A restauração em andamento. Existe desde o primeiro pedido até o fim. */
export type Restore = z.infer<typeof restoreSchema>;

export async function findRestore(database: D1Database): Promise<Restore | undefined> {
  const [row] = await drizzle(database)
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, RESTORE_KEY));
  return row && restoreSchema.parse(JSON.parse(row.value));
}

/** Só começa em um banco sem contas, caixas nem mensagens, ou continua a mesma cópia. */
export async function beginRestore(database: D1Database, restore: Restore): Promise<boolean> {
  const { meta } = await drizzle(database).run(sql`
    INSERT INTO ${settings} (key, value, updated_at)
    SELECT ${RESTORE_KEY}, ${JSON.stringify(restore)}, ${Date.now()}
    WHERE EXISTS (
        SELECT 1 FROM ${settings}
        WHERE key = ${RESTORE_KEY} AND value ->> 'backupId' = ${restore.backupId})
      OR NOT EXISTS (SELECT 1 FROM ${settings} WHERE key = ${RESTORE_KEY})
        AND NOT EXISTS (SELECT 1 FROM users)
        AND NOT EXISTS (SELECT 1 FROM mailboxes)
        AND NOT EXISTS (SELECT 1 FROM messages)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);
  return meta.changes > 0;
}

/** Encerra a restauração e devolve quantas mensagens existem agora. */
export async function endRestore(database: D1Database, startedAt: number): Promise<number> {
  const db = drizzle(database);
  await db.batch([
    db.delete(settings).where(eq(settings.key, RESTORE_KEY)),
    activityRecord(database, SYSTEM, { kind: 'backup_restored', startedAt }),
  ]);
  return (await db.get<{ total: number }>(sql`SELECT count(*) AS total FROM messages`)).total;
}

interface Table {
  columns: string[];
  /** Ligações com outras tabelas, pela coluna. */
  parents: Map<string, { table: string; column: string; isOptional: boolean }>;
}

async function describeTable(database: D1Database, name: string): Promise<Table | undefined> {
  if (!COPIED_TABLES.includes(name)) return undefined;
  const [columns, links] = await database.batch<Record<string, string>>([
    database.prepare('SELECT name FROM pragma_table_info(?)').bind(name),
    database
      .prepare('SELECT "table", "from", "to", on_delete FROM pragma_foreign_key_list(?)')
      .bind(name),
  ]);
  if (columns === undefined) return undefined;
  return {
    columns: columns.results.map((column) => column.name ?? ''),
    parents: new Map(
      (links?.results ?? []).map((link) => [
        link.from ?? '',
        {
          table: link.table ?? '',
          column: link.to ?? '',
          isOptional: link.on_delete === 'SET NULL',
        },
      ]),
    ),
  };
}

/**
 * Comando que grava linhas de uma tabela. Os nomes vêm do próprio banco, nunca do arquivo. O que
 * apontava para algo que não veio é descartado, ou perde só a ligação se ela for opcional.
 */
function insertInto(
  name: string,
  { columns, parents }: Table,
  valueOf: (column: string) => string,
) {
  const conditions: string[] = [];
  const values = columns.map((column) => {
    const value = valueOf(column);
    const parent = parents.get(column);
    if (parent === undefined) return value;
    const exists = `EXISTS (SELECT 1 FROM "${parent.table}" p WHERE p."${parent.column}" = ${value})`;
    if (parent.isOptional) return `CASE WHEN ${exists} THEN ${value} END`;
    conditions.push(exists);
    return value;
  });
  return {
    head: `INSERT OR IGNORE INTO "${name}" (${columns.map((column) => `"${column}"`).join(', ')})
      SELECT ${values.join(', ')}`,
    where: ['true', ...conditions].join(' AND '),
  };
}

/** Refaz a busca das mensagens que ainda não estão nela, como na migration 0009. */
const INDEX_MESSAGES = `
  INSERT INTO message_search (rowid, subject, sender, recipients, body, files)
  SELECT m.seq, m.subject,
    concat_ws(' ', m.from_name, m.from_address, (
      SELECT group_concat(r.name || ' ' || r.address, ' ') FROM message_recipients r
      WHERE r.message_id = m.id AND r.kind = 'reply_to')),
    coalesce((
      SELECT group_concat(r.name || ' ' || r.address, ' ') FROM message_recipients r
      WHERE r.message_id = m.id AND r.kind <> 'reply_to'), ''),
    m.text,
    coalesce((
      SELECT group_concat(a.file_name, ' ') FROM attachments a WHERE a.message_id = m.id), '')
  FROM messages m
  WHERE m.id IN (SELECT value FROM json_each(?))
    AND NOT EXISTS (SELECT 1 FROM message_search s WHERE s.rowid = m.seq)`;

function groupByTable(rows: readonly BackupRow[]): Map<string, BackupRow['row'][]> {
  const groups = new Map<string, BackupRow['row'][]>();
  for (const { table, row } of rows) {
    const group = groups.get(table);
    if (group === undefined) groups.set(table, [row]);
    else group.push(row);
  }
  return groups;
}

/** Grava uma parte de uma vez só. Repetir não duplica. Devolve `false` se ela tem algo estranho. */
export async function restoreRows(
  database: D1Database,
  rows: readonly BackupRow[],
): Promise<boolean> {
  const statements: D1PreparedStatement[] = [];
  for (const [name, group] of groupByTable(rows)) {
    const table = await describeTable(database, name);
    if (table === undefined) return false;
    const known = new Set(table.columns);
    if (group.some((row) => Object.keys(row).some((column) => !known.has(column)))) return false;

    const many = insertInto(name, table, (column) => `(value ->> '$."${column}"')`);
    const insertMany = (items: string[]) => {
      if (items.length === 0) return;
      const query = `${many.head} FROM json_each(?) WHERE ${many.where}`;
      statements.push(database.prepare(query).bind(`[${items.join(',')}]`));
    };
    let items: string[] = [];
    let size = 0;
    for (const row of group) {
      const json = JSON.stringify(row);
      if (json.length > MAX_JSON) {
        // Grande demais para um parâmetro só: cada coluna vai no seu.
        const one = insertInto(
          name,
          table,
          (column) => `?${(table.columns.indexOf(column) + 1).toString()}`,
        );
        statements.push(
          database
            .prepare(`${one.head} WHERE ${one.where}`)
            .bind(...table.columns.map((column) => row[column] ?? null)),
        );
        continue;
      }
      if (size + json.length > MAX_JSON) {
        insertMany(items);
        [items, size] = [[], 0];
      }
      items.push(json);
      size += json.length;
    }
    insertMany(items);
  }
  const ids = rows.filter(({ table }) => table === 'messages').map(({ row }) => row.id);
  if (ids.length > 0) statements.push(database.prepare(INDEX_MESSAGES).bind(JSON.stringify(ids)));
  if (statements.length > 0) await database.batch(statements);
  return true;
}
