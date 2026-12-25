import type { Filter, FilterConditions, MessageId } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';

import { attachments, messages } from '../../db/schema';
import { field, valuesOf } from '../messages/json-values';

const COLUMNS = {
  from: 'sender',
  to: 'recipients',
  subject: 'subject',
  words: '{subject body}',
} as const;

/** Pedido ao índice da busca. Entre aspas, nada do que a pessoa digitou vira comando do FTS5. */
function toExpression(conditions: FilterConditions): string | null {
  const parts = (['from', 'to', 'subject', 'words'] as const)
    .filter((name) => conditions[name].length > 0)
    .map((name) => {
      const terms = conditions[name].map((term) => `"${term.replaceAll('"', '""')}"`);
      return `(${COLUMNS[name]} : (${terms.join(' OR ')}))`;
    });
  return parts.length === 0 ? null : parts.join(' AND ');
}

/** Usa o mesmo índice do que chega: a prévia mostra exatamente o que o filtro faria. */
export function isCaughtBy(conditions: FilterConditions, table: string): SQL {
  const expression = toExpression(conditions);
  const column = (name: string) => sql.raw(`${table}.${name}`);
  return sql.join(
    [
      sql`${column('folder')} IN ('inbox', 'archive')`,
      ...(expression === null
        ? []
        : [
            sql`${column('seq')} IN
              (SELECT rowid FROM message_search WHERE message_search MATCH ${expression})`,
          ]),
      ...(conditions.hasAttachment
        ? [sql`EXISTS (SELECT 1 FROM ${attachments} a WHERE a.message_id = ${column('id')})`]
        : []),
    ],
    sql` AND `,
  );
}

/**
 * Comando que aplica os filtros a uma mensagem que acabou de ser gravada. Todos em um só, porque o
 * plano grátis limita os comandos por execução. O que foi para o spam continua lá. Se um filtro
 * arquiva e outro exclui, ela é arquivada: `min` escolhe `archive`, e nada se perde.
 */
export function applyFilters(db: DrizzleD1Database, id: MessageId, filters: readonly Filter[]) {
  const rules = filters.map(({ conditions, actions }) => ({
    ...actions,
    expression: toExpression(conditions),
    hasAttachment: conditions.hasAttachment,
  }));
  const found = sql`(
    SELECT count(*) AS total, max(${field('isRead')}) AS is_read,
      max(${field('isStarred')}) AS is_starred, min(${field('folder')}) AS folder
    FROM ${valuesOf(rules)}
    WHERE (${field('expression')} IS NULL OR EXISTS (
        SELECT 1 FROM message_search
        WHERE message_search.rowid = (SELECT o.seq FROM ${messages} o WHERE o.id = ${id})
          AND message_search MATCH ${field('expression')}))
      AND (${field('hasAttachment')} = 0 OR EXISTS (
        SELECT 1 FROM ${attachments} a WHERE a.message_id = ${id}))
  ) AS found`;
  return db
    .update(messages)
    .set({
      isRead: sql`found.is_read`,
      isStarred: sql`found.is_starred`,
      folder: sql`coalesce(found.folder, messages.folder)`,
    })
    .from(found)
    .where(sql`messages.id = ${id} AND messages.folder = 'inbox' AND found.total > 0`);
}
