import {
  filterIdSchema,
  MAX_BLOCKED_SENDERS,
  MAX_FILTERS,
  type Filter,
  type FilterId,
  type FilterPreview,
  type FilterRequest,
  type MailboxId,
  type MailboxRules,
  type User,
} from '@andoriko/contracts';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { blockedSenders, filters, messages } from '../../db/schema';
import { newId } from '../../ids';
import { activityRecordIfChanged } from '../audit/audit.repository';
import { isCaughtBy } from './match-filter';

const MAX_EXAMPLES = 5;

interface OwnMailbox {
  id: MailboxId;
  name: string;
}

export function listFilters(database: D1Database, mailboxId: MailboxId): Promise<Filter[]> {
  return drizzle(database)
    .select({ id: filters.id, conditions: filters.conditions, actions: filters.actions })
    .from(filters)
    .where(eq(filters.mailboxId, mailboxId))
    .orderBy(filters.id);
}

export async function listRules(database: D1Database, mailboxId: MailboxId): Promise<MailboxRules> {
  const blocked = await drizzle(database)
    .select({ sender: blockedSenders.sender })
    .from(blockedSenders)
    .where(eq(blockedSenders.mailboxId, mailboxId))
    .orderBy(blockedSenders.sender);
  return {
    filters: await listFilters(database, mailboxId),
    blockedSenders: blocked.map(({ sender }) => sender),
  };
}

/** Vazio se a caixa já tem filtros demais. */
export async function createFilter(
  database: D1Database,
  actor: User,
  mailbox: OwnMailbox,
  { conditions, actions }: FilterRequest,
): Promise<FilterId | undefined> {
  const db = drizzle(database);
  const id = filterIdSchema.parse(newId());
  const [created] = await db.batch([
    // Na ordem das colunas em `schema.ts`.
    db.insert(filters).select(sql`
      SELECT ${id}, ${mailbox.id}, ${JSON.stringify(conditions)}, ${JSON.stringify(actions)}
      WHERE (SELECT count(*) FROM ${filters} WHERE mailbox_id = ${mailbox.id}) < ${MAX_FILTERS}
    `),
    activityRecordIfChanged(database, actor, { kind: 'filter_saved', mailbox: mailbox.name }),
  ]);
  return created.meta.changes === 1 ? id : undefined;
}

const isFilterOf = (mailbox: OwnMailbox, id: FilterId) =>
  and(eq(filters.id, id), eq(filters.mailboxId, mailbox.id));

export async function updateFilter(
  database: D1Database,
  actor: User,
  mailbox: OwnMailbox,
  id: FilterId,
  { conditions, actions }: FilterRequest,
): Promise<boolean> {
  const db = drizzle(database);
  const [updated] = await db.batch([
    db.update(filters).set({ conditions, actions }).where(isFilterOf(mailbox, id)),
    activityRecordIfChanged(database, actor, { kind: 'filter_saved', mailbox: mailbox.name }),
  ]);
  return updated.meta.changes === 1;
}

export async function removeFilter(
  database: D1Database,
  actor: User,
  mailbox: OwnMailbox,
  id: FilterId,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db.delete(filters).where(isFilterOf(mailbox, id)),
    activityRecordIfChanged(database, actor, { kind: 'filter_removed', mailbox: mailbox.name }),
  ]);
}

/** O que o filtro faria com o que já chegou, sem mudar nada. A caixa já foi conferida. */
export async function previewFilter(
  database: D1Database,
  mailboxId: MailboxId,
  { conditions, actions: { folder, isRead, isStarred } }: FilterRequest,
): Promise<FilterPreview> {
  const db = drizzle(database);
  const changes: SQL[] = [
    ...(folder === null ? [] : [sql`m.folder <> ${folder}`]),
    ...(isRead ? [sql`m.is_read = 0`] : []),
    ...(isStarred ? [sql`m.is_starred = 0`] : []),
  ];
  const wouldChange = sql`(${sql.join(changes, sql` OR `)})`;
  const caught = sql`${messages} m WHERE m.mailbox_id = ${mailboxId} AND ${isCaughtBy(conditions, 'm')}`;
  const [totals, examples] = await Promise.all([
    db.get<{ matched: number; changed: number }>(sql`
      SELECT count(*) AS matched, coalesce(sum(${wouldChange}), 0) AS changed FROM ${caught}
    `),
    db.all<FilterPreview['examples'][number]>(sql`
      SELECT m.id, coalesce(nullif(m.from_name, ''), m.from_address) AS sender, m.subject,
        m.received_at AS receivedAt
      FROM ${caught} ORDER BY ${wouldChange} DESC, m.received_at DESC LIMIT ${MAX_EXAMPLES}
    `),
  ]);
  return { ...totals, examples };
}

/** Diz se deu: falso só quando a lista está cheia. */
export async function setBlocked(
  database: D1Database,
  actor: User,
  mailbox: OwnMailbox,
  sender: string,
  isBlocked: boolean,
): Promise<boolean> {
  const db = drizzle(database);
  const isThis = and(eq(blockedSenders.mailboxId, mailbox.id), eq(blockedSenders.sender, sender));
  if (!isBlocked) {
    await db.batch([
      db.delete(blockedSenders).where(isThis),
      activityRecordIfChanged(database, actor, { kind: 'sender_unblocked', mailbox: mailbox.name }),
    ]);
    return true;
  }
  await db.batch([
    db.insert(blockedSenders).select(sql`
      SELECT ${mailbox.id}, ${sender}
      WHERE (SELECT count(*) FROM ${blockedSenders} WHERE mailbox_id = ${mailbox.id})
        < ${MAX_BLOCKED_SENDERS}
      ON CONFLICT DO NOTHING
    `),
    activityRecordIfChanged(database, actor, { kind: 'sender_blocked', mailbox: mailbox.name }),
  ]);
  return (await db.select().from(blockedSenders).where(isThis)).length > 0;
}
