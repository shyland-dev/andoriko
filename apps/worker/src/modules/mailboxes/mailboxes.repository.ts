import type { MailboxId } from '@andoriko/contracts';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses } from '../../db/schema';

/** Os endereços são gravados em minúsculas, e quem envia pode usar qualquer caixa. */
export async function findMailboxByAddress(
  database: D1Database,
  address: string,
): Promise<MailboxId | undefined> {
  const [row] = await drizzle(database)
    .select({ mailboxId: addresses.mailboxId })
    .from(addresses)
    .where(eq(addresses.address, address.toLowerCase()));
  return row?.mailboxId;
}
