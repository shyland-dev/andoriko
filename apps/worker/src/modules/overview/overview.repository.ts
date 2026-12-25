import { OVERVIEW_DAYS, type Overview, type User } from '@andoriko/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import {
  addresses,
  inboundDeliveries,
  mailboxes,
  messageRecipients,
  outbox,
} from '../../db/schema';
import { activityRecordIfChanged } from '../audit/audit.repository';
import { readLatest } from '../backup/backup.repository';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_FAILED = 50;
/** A cópia é diária: dois dias sem nenhuma já é sinal de defeito. */
const BACKUP_LATE = 2 * DAY;

function findBackupProblem(
  { latest, complete }: Awaited<ReturnType<typeof readLatest>>,
  now: number,
): Overview['backupProblem'] {
  if (latest?.status === 'failed') return 'failed';
  return complete !== undefined && complete.startedAt < now - BACKUP_LATE ? 'late' : null;
}

/** Contagens da instalação inteira. Nunca lê remetente, assunto nem corpo. */
export async function readOverview(
  database: D1Database,
  now: number,
  offset: number,
): Promise<Overview> {
  const shift = offset * MINUTE;
  const today = Math.floor((now + shift) / DAY);
  const firstDay = today - OVERVIEW_DAYS + 1;
  const start = firstDay * DAY - shift;
  const local = new Date(now + shift);
  const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth()) - shift;
  const db = drizzle(database);

  const byDay = (time: unknown) => sql<number>`(${time} + ${shift}) / ${DAY}`;
  const [received, sent, outcomes, counts, failedDeliveries, size, backup] = await Promise.all([
    db.all<{ day: number; total: number }>(sql`
      SELECT CAST(${byDay(sql`received_at`)} AS INTEGER) AS day, count(*) AS total
      FROM ${inboundDeliveries}
      WHERE status = 'processed' AND received_at >= ${start} GROUP BY 1`),
    db.all<{ day: number; total: number }>(sql`
      SELECT CAST(${byDay(sql`send_at`)} AS INTEGER) AS day, count(*) AS total
      FROM ${outbox} WHERE status = 'sent' AND send_at >= ${start} GROUP BY 1`),
    db.all<{ status: keyof Overview['outcomes']; total: number }>(sql`
      SELECT coalesce(r.delivery_status, 'unknown') AS status, count(*) AS total
      FROM ${outbox} o JOIN ${messageRecipients} r ON r.message_id = o.message_id
      WHERE o.status = 'sent' AND o.send_at >= ${start} AND r.kind IN ('to', 'cc', 'bcc')
      GROUP BY 1`),
    db.get<{ unsent: number; failed: number; month: number }>(sql`
      SELECT
        (SELECT count(*) FROM ${outbox} WHERE status IN ('failed', 'unknown')) AS unsent,
        (SELECT count(*) FROM ${inboundDeliveries} WHERE status = 'failed') AS failed,
        (SELECT count(*) FROM ${outbox} WHERE status = 'sent' AND send_at >= ${monthStart}) AS month`),
    db.all<{ id: string; recipient: string; receivedAt: number; size: number; found: number }>(sql`
      SELECT d.id, d.recipient, d.received_at AS receivedAt, d.size,
        EXISTS (SELECT 1 FROM ${addresses} a JOIN ${mailboxes} b ON b.id = a.mailbox_id
          WHERE a.address = iif(instr(d.recipient, '+') = 0, d.recipient,
            substr(d.recipient, 1, instr(d.recipient, '+') - 1)
              || substr(d.recipient, instr(d.recipient, '@')))
          AND b.deletes_at IS NULL) AS found
      FROM ${inboundDeliveries} d WHERE d.status = 'failed'
      ORDER BY d.received_at DESC LIMIT ${MAX_FAILED}`),
    // O D1 diz o tamanho do banco na resposta de qualquer consulta.
    database.prepare('SELECT 1').run(),
    readLatest(database),
  ]);

  const totals = (rows: { day: number; total: number }[]) =>
    new Map(rows.map(({ day, total }) => [day, total]));
  const [receivedByDay, sentByDay] = [totals(received), totals(sent)];
  const outcomeOf = (status: keyof Overview['outcomes']) =>
    outcomes.find((row) => row.status === status)?.total ?? 0;
  return {
    days: Array.from({ length: OVERVIEW_DAYS }, (_, index) => ({
      date: new Date((firstDay + index) * DAY).toISOString().slice(0, 10),
      received: receivedByDay.get(firstDay + index) ?? 0,
      sent: sentByDay.get(firstDay + index) ?? 0,
    })),
    outcomes: {
      delivered: outcomeOf('delivered'),
      delayed: outcomeOf('delayed'),
      bounced: outcomeOf('bounced'),
      complained: outcomeOf('complained'),
      unknown: outcomeOf('unknown'),
    },
    unsent: counts.unsent,
    failedDeliveries: failedDeliveries.map(({ found, ...delivery }) => ({
      ...delivery,
      hasMailbox: found === 1,
    })),
    failedTotal: counts.failed,
    databaseBytes: size.meta.size_after,
    backupProblem: findBackupProblem(backup, now),
    sentThisMonth: counts.month,
  };
}

/** Devolve `false` se a entrega não está mais com falha: outra pessoa já pediu, ou ela chegou. */
export async function reopenDelivery(
  database: D1Database,
  actor: User,
  id: string,
  recipient: string,
): Promise<boolean> {
  const db = drizzle(database);
  const [reopened] = await db.batch([
    db
      .update(inboundDeliveries)
      .set({ status: 'pending' })
      .where(and(eq(inboundDeliveries.id, id), eq(inboundDeliveries.status, 'failed'))),
    activityRecordIfChanged(database, actor, { kind: 'delivery_retried', recipient }),
  ]);
  return reopened.meta.changes > 0;
}

export async function findRecipient(database: D1Database, id: string): Promise<string | undefined> {
  const [row] = await drizzle(database)
    .select({ recipient: inboundDeliveries.recipient })
    .from(inboundDeliveries)
    .where(eq(inboundDeliveries.id, id));
  return row?.recipient;
}
