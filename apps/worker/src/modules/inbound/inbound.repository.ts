import { and, eq, lt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { inboundDeliveries } from '../../db/schema';

export interface Delivery {
  id: string;
  recipient: string;
  size: number;
  receivedAt: number;
}

export type DeliveryStatus = (typeof inboundDeliveries.$inferSelect)['status'];

export async function findDeliveryStatus(
  database: D1Database,
  id: string,
): Promise<DeliveryStatus | undefined> {
  const [row] = await drizzle(database)
    .select({ status: inboundDeliveries.status })
    .from(inboundDeliveries)
    .where(eq(inboundDeliveries.id, id));
  return row?.status;
}

export async function findDelivery(
  database: D1Database,
  id: string,
): Promise<Pick<Delivery, 'recipient' | 'receivedAt'> | undefined> {
  const [row] = await drizzle(database)
    .select({
      recipient: inboundDeliveries.recipient,
      receivedAt: inboundDeliveries.receivedAt,
    })
    .from(inboundDeliveries)
    .where(eq(inboundDeliveries.id, id));
  return row;
}

/** A fila pode entregar o mesmo aviso mais de uma vez: repetir não muda nada. */
export async function insertDelivery(database: D1Database, delivery: Delivery): Promise<void> {
  await drizzle(database)
    .insert(inboundDeliveries)
    .values({ ...delivery, status: 'pending' })
    .onConflictDoNothing();
}

/** A falha pode ter acontecido antes de a entrega ser registrada. Uma já concluída não muda. */
export async function markDeliveryFailed(database: D1Database, delivery: Delivery): Promise<void> {
  await drizzle(database)
    .insert(inboundDeliveries)
    .values({ ...delivery, status: 'failed' })
    .onConflictDoUpdate({
      target: inboundDeliveries.id,
      set: { status: 'failed' },
      setWhere: eq(inboundDeliveries.status, 'pending'),
    });
}

export async function markDeliveryDuplicate(database: D1Database, id: string): Promise<void> {
  await drizzle(database)
    .update(inboundDeliveries)
    .set({ status: 'duplicate' })
    .where(eq(inboundDeliveries.id, id));
}

/** Entregas registradas que ninguém terminou de processar. */
export async function listStuckDeliveries(
  database: D1Database,
  before: number,
  limit: number,
): Promise<string[]> {
  const rows = await drizzle(database)
    .select({ id: inboundDeliveries.id })
    .from(inboundDeliveries)
    .where(and(eq(inboundDeliveries.status, 'pending'), lt(inboundDeliveries.receivedAt, before)))
    .orderBy(inboundDeliveries.receivedAt)
    .limit(limit);
  return rows.map(({ id }) => id);
}

/** Dos ids pedidos, os que não têm registro. */
export async function filterUnregistered(database: D1Database, ids: string[]): Promise<string[]> {
  const rows = await drizzle(database).all<{ id: string }>(sql`
    SELECT value AS id FROM json_each(${JSON.stringify(ids)})
    WHERE value NOT IN (SELECT id FROM ${inboundDeliveries} WHERE id IN
      (SELECT value FROM json_each(${JSON.stringify(ids)})))
  `);
  return rows.map(({ id }) => id);
}
