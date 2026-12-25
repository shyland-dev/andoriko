import type { MailView } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';

const OUTSIDE = ['scheduled', 'spam', 'trash'];

/** Mensagens que aparecem em uma lista. */
export function isInView(view: MailView, table: string): SQL {
  const column = (name: string) => sql.raw(`${table}.${name}`);
  // Com `NOT IN`, o SQLite monta uma tabela temporária a partir de três valores, e lê bem mais.
  const isInside = sql.join(
    OUTSIDE.map((folder) => sql`${column('folder')} <> ${sql.raw(`'${folder}'`)}`),
    sql` AND `,
  );
  switch (view) {
    case 'all':
      return isInside;
    case 'starred':
      return sql`${column('is_starred')} = 1 AND ${isInside}`;
    case 'inbox':
    case 'archive':
    case 'sent':
    case 'scheduled':
    case 'spam':
    case 'trash':
      return sql`${column('folder')} = ${view}`;
  }
}
