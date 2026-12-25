import {
  activityIdSchema,
  type ActivityEvent,
  type ActivityId,
  type ActivityPage,
  type User,
  type UserId,
} from '@andoriko/contracts';
import { desc, lt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { auditLog } from '../../db/schema';
import { newId } from '../../ids';

const PAGE_SIZE = 50;

type Actor = Pick<User, 'name'> & { id: UserId | 'system' };

/** Quem assina o que o cron faz. */
export const SYSTEM: Actor = { id: 'system', name: 'Andoriko' };

/**
 * Comando que registra uma ação de administração. Vai no mesmo lote da ação: assim não existe
 * mudança sem registro nem registro de algo que não aconteceu.
 */
export function activityRecord(database: D1Database, actor: Actor, event: ActivityEvent) {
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

/**
 * O mesmo registro, para uma ação que pode não mudar nada. Só grava se o comando logo antes dele no
 * lote mudou alguma linha.
 */
export function activityRecordIfChanged(database: D1Database, actor: Actor, event: ActivityEvent) {
  // Na ordem das colunas em `schema.ts`. Um `run` com SQL solto não entra em lote no D1.
  return drizzle(database).insert(auditLog).select(sql`
    SELECT ${newId()}, ${Date.now()}, ${actor.id}, ${actor.name}, ${JSON.stringify(event)}
    WHERE changes() > 0
  `);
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
