import { drizzle } from 'drizzle-orm/d1';

import { inboundDeliveries } from '../../db/schema';

export interface Delivery {
  id: string;
  recipient: string;
  size: number;
  receivedAt: number;
}

/** A fila pode entregar o mesmo aviso mais de uma vez: repetir não muda nada. */
export async function insertDelivery(database: D1Database, delivery: Delivery): Promise<void> {
  await drizzle(database)
    .insert(inboundDeliveries)
    .values({ ...delivery, status: 'pending' })
    .onConflictDoNothing();
}

/** A falha pode ter acontecido antes de a entrega ser registrada. */
export async function markDeliveryFailed(database: D1Database, delivery: Delivery): Promise<void> {
  await drizzle(database)
    .insert(inboundDeliveries)
    .values({ ...delivery, status: 'failed' })
    .onConflictDoUpdate({ target: inboundDeliveries.id, set: { status: 'failed' } });
}
