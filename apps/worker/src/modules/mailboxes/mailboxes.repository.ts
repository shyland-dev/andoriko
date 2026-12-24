import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses } from '../../db/schema';

/** Os endereços são gravados em minúsculas, e quem envia pode usar qualquer caixa. */
export async function addressExists(database: D1Database, address: string): Promise<boolean> {
  const rows = await drizzle(database)
    .select({ address: addresses.address })
    .from(addresses)
    .where(eq(addresses.address, address.toLowerCase()));
  return rows.length > 0;
}
