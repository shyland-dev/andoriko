import type { ActivityEvent, User } from '@andoriko/contracts';
import { asc, eq, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, mailboxes, settings } from '../../db/schema';
import { activityRecord, activityRecordIfChanged } from '../audit/audit.repository';

const TOKEN_KEY = 'cloudflare_token';

/** Cifrado. */
export async function findToken(database: D1Database): Promise<string | undefined> {
  const [row] = await drizzle(database)
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, TOKEN_KEY));
  return row?.value;
}

export async function saveToken(database: D1Database, actor: User, sealed: string): Promise<void> {
  const db = drizzle(database);
  const values = { value: sealed, updatedAt: Date.now() };
  await db.batch([
    db
      .insert(settings)
      .values({ key: TOKEN_KEY, ...values })
      .onConflictDoUpdate({ target: settings.key, set: values }),
    activityRecord(database, actor, { kind: 'cloudflare_token_changed', change: 'saved' }),
  ]);
}

export async function deleteToken(database: D1Database, actor: User): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.delete(settings).where(eq(settings.key, TOKEN_KEY)),
    activityRecordIfChanged(database, actor, {
      kind: 'cloudflare_token_changed',
      change: 'removed',
    }),
  ]);
}

/** Chamar antes do pedido: o Cloudflare pode mudar mesmo sem responder. */
export async function recordRequest(
  database: D1Database,
  actor: User,
  event: ActivityEvent,
): Promise<void> {
  await activityRecord(database, actor, event);
}

/** Endereços que recebem. Os de uma caixa em exclusão ficam de fora. */
export async function listAddresses(database: D1Database): Promise<string[]> {
  const rows = await drizzle(database)
    .select({ address: addresses.address })
    .from(addresses)
    .innerJoin(mailboxes, eq(mailboxes.id, addresses.mailboxId))
    .where(isNull(mailboxes.deletesAt))
    .orderBy(asc(addresses.address));
  return rows.map(({ address }) => address);
}
