import type { SearchFilter, SearchQuery, SearchTerm } from '@andoriko/core';
import { sql, type SQL } from 'drizzle-orm';

import { attachments } from '../../db/schema';

/** Entre aspas, nada do que a pessoa digitou vira comando do FTS5. */
function toExpression({ field, text, isPrefix }: SearchTerm): string {
  const quoted = `"${text.replaceAll('"', '""')}"${isPrefix ? '*' : ''}`;
  return field === undefined ? quoted : `${field} : ${quoted}`;
}

const rowsWith = (expression: string) =>
  sql`(SELECT rowid FROM message_search WHERE message_search MATCH ${expression})`;

function isFiltered(filter: SearchFilter, table: string): SQL {
  const column = (name: string) => sql.raw(`${table}.${name}`);
  switch (filter.kind) {
    case 'read':
      // Literal: um parâmetro impediria o uso do índice de não lidas.
      return sql`${column('is_read')} = ${sql.raw(filter.value ? '1' : '0')}`;
    case 'starred':
      return sql`${column('is_starred')} = ${sql.raw(filter.value ? '1' : '0')}`;
    case 'attachment':
      return sql`${sql.raw(filter.value ? '' : 'NOT')} EXISTS
        (SELECT 1 FROM ${attachments} a WHERE a.message_id = ${column('id')})`;
    case 'after':
      return sql`${column('received_at')} >= ${filter.time}`;
    case 'before':
      return sql`${column('received_at')} < ${filter.time}`;
  }
}

export const hasText = ({ terms }: SearchQuery) => terms.some(({ isExcluded }) => !isExcluded);

/** Mensagens que atendem a tudo o que foi pedido. */
export function isMatch({ terms, filters }: SearchQuery, table: string): SQL {
  const seq = sql.raw(`${table}.seq`);
  const wanted = terms.filter(({ isExcluded }) => !isExcluded).map(toExpression);
  const unwanted = terms.filter(({ isExcluded }) => isExcluded).map(toExpression);
  return sql.join(
    [
      ...(wanted.length > 0 ? [sql`${seq} IN ${rowsWith(wanted.join(' AND '))}`] : []),
      ...(unwanted.length > 0 ? [sql`${seq} NOT IN ${rowsWith(unwanted.join(' OR '))}`] : []),
      ...filters.map((filter) => isFiltered(filter, table)),
    ],
    sql` AND `,
  );
}
