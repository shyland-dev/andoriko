import {
  activityIdSchema,
  type ActivityEvent,
  type ActivityId,
  type ActivityPage,
  type User,
} from '@andoriko/contracts';
import { desc, lt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { auditLog } from '../../db/schema';
import { newId } from '../../ids';

const PAGE_SIZE = 50;

/**
 * Comando que registra uma ação de administração. Vai no mesmo lote da ação: assim não existe
 * mudança sem registro nem registro de algo que não aconteceu.
 */
export function activityRecord(database: D1Database, actor: User, event: ActivityEvent) {
  return drizzle(database)
    .insert(auditLog)
    .values({
      id: activityIdSchema.parse(newId()),
      occurredAt: Date.now(),
      actorId: actor.id,
      actorName: actor.name,
      event,
    });
}

export async function listActivities(
  database: D1Database,
  cursor: ActivityId | undefined,
): Promise<ActivityPage> {
  const rows = await drizzle(database)
    .select({
      id: auditLog.id,
      occurredAt: auditLog.occurredAt,
      actorName: auditLog.actorName,
      event: auditLog.event,
    })
    .from(auditLog)
    .where(cursor === undefined ? undefined : lt(auditLog.id, cursor))
    .orderBy(desc(auditLog.id))
    .limit(PAGE_SIZE + 1);
  const activities = rows.slice(0, PAGE_SIZE);
  const hasMore = rows.length > PAGE_SIZE;
  return { activities, nextCursor: hasMore ? (activities.at(-1)?.id ?? null) : null };
}
