import type { DeliveryStatus, SuppressedAddress, SuppressionReason } from '@andoriko/contracts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';

import { suppressedAddresses } from '../../db/schema';
import { valuesOf } from '../messages/json-values';

/**
 * Comandos que atualizam a lista com o que um aviso trouxe. Vão no lote do aviso, logo depois do
 * comando que o grava, e só agem se ele mudou algo: um aviso repetido não põe de volta um endereço
 * que já saiu da lista. Uma entrega prova que o endereço existe, mas não desfaz uma reclamação.
 */
export function suppressionChanges(
  db: DrizzleD1Database,
  address: string,
  status: DeliveryStatus,
  reason: SuppressionReason | undefined,
) {
  const key = address.toLowerCase();
  if (reason !== undefined) {
    return [
      db.insert(suppressedAddresses).select(sql`
        SELECT ${key}, ${reason}, ${Date.now()} WHERE changes() > 0
        ON CONFLICT (address) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at
      `),
    ];
  }
  if (status !== 'delivered') return [];
  return [
    db
      .delete(suppressedAddresses)
      .where(
        and(
          eq(suppressedAddresses.address, key),
          eq(suppressedAddresses.reason, 'bounced'),
          sql`changes() > 0`,
        ),
      ),
  ];
}

/** Os que estão na lista, entre os endereços dados. */
export async function findSuppressed(
  database: D1Database,
  addresses: readonly string[],
): Promise<SuppressedAddress[]> {
  const keys = addresses.map((address) => address.toLowerCase());
  return drizzle(database)
    .select({ address: suppressedAddresses.address, reason: suppressedAddresses.reason })
    .from(suppressedAddresses)
    .where(inArray(suppressedAddresses.address, sql`(SELECT value FROM ${valuesOf(keys)})`))
    .orderBy(suppressedAddresses.address);
}
