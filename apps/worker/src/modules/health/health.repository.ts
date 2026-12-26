import { drizzle } from 'drizzle-orm/d1';

import { settings } from '../../db/schema';

/** Lê uma tabela real: além da conexão, confere que as migrations foram aplicadas. */
export async function pingDatabase(database: D1Database): Promise<void> {
  await drizzle(database).select({ key: settings.key }).from(settings).limit(1);
}
