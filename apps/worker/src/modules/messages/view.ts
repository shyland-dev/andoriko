import type { MailView } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';

const OUTSIDE = sql.raw("('spam', 'trash')");

/** Mensagens que aparecem em uma lista. */
export function isInView(view: MailView, table: string): SQL {
  const column = (name: string) => sql.raw(`${table}.${name}`);
  switch (view) {
    case 'all':
      return sql`${column('folder')} NOT IN ${OUTSIDE}`;
    case 'starred':
      return sql`${column('is_starred')} = 1 AND ${column('folder')} NOT IN ${OUTSIDE}`;
    case 'inbox':
    case 'archive':
    case 'sent':
    case 'spam':
    case 'trash':
      return sql`${column('folder')} = ${view}`;
  }
}
