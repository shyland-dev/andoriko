import type { MailboxId, MessageId, SpamLevel, User } from '@andoriko/contracts';
import { listWords, type SpamLesson } from '@andoriko/core';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import {
  addresses,
  blockedSenders,
  mailboxes,
  messageRecipients,
  messages,
  outbox,
  spamLessons,
} from '../../db/schema';
import { activityRecordIfChanged } from '../audit/audit.repository';
import { field, valuesOf } from '../messages/json-values';

/** Os mais recentes de cada lado. O que a caixa recebe muda com o tempo. */
const MAX_LESSONS = 150;
/** De um pedido que muda mil mensagens, as mais recentes já ensinam o bastante. */
const MAX_TAUGHT = 100;

/** O endereço, o domínio dele e os domínios acima: o que, bloqueado, alcança este remetente. */
function listBlockable(address: string): string[] {
  const labels = address.slice(address.lastIndexOf('@') + 1).split('.');
  return [address, ...labels.map((_, index) => labels.slice(index).join('.'))];
}

export type Verdict = 'spam' | 'ham' | 'kept';

/** O que a caixa sabe sobre um remetente. */
export async function findSenderHistory(
  database: D1Database,
  mailboxId: MailboxId,
  sender: string,
): Promise<{
  level: SpamLevel;
  isBlocked: boolean;
  isOwnAddress: boolean;
  lesson: 'spam' | 'ham' | null;
  isKnown: boolean;
}> {
  const [row] = await drizzle(database)
    .select({
      level: mailboxes.spamLevel,
      isBlocked: sql<number>`EXISTS (SELECT 1 FROM ${blockedSenders} b
        WHERE b.mailbox_id = ${mailboxId}
          AND b.sender IN (SELECT value FROM ${valuesOf(listBlockable(sender))}))`,
      isOwnAddress: sql<number>`EXISTS (SELECT 1 FROM ${addresses} a WHERE a.address = ${sender})`,
      lesson: sql<'spam' | 'ham' | null>`(SELECT l.verdict FROM ${spamLessons} l
        WHERE l.mailbox_id = ${mailboxId} AND l.sender = ${sender} AND l.verdict <> 'kept'
          AND l.sender <> '' ORDER BY l.taught_at DESC LIMIT 1)`,
      isKnown: sql<number>`EXISTS (SELECT 1 FROM ${messageRecipients} r
        JOIN ${messages} m ON m.id = r.message_id
        WHERE r.address = ${sender} AND r.kind <> 'reply_to'
          AND m.mailbox_id = ${mailboxId} AND m.folder = 'sent')`,
    })
    .from(mailboxes)
    .where(eq(mailboxes.id, mailboxId));
  if (row === undefined) throw new Error('A caixa não existe mais');
  return {
    ...row,
    isBlocked: row.isBlocked === 1,
    isOwnAddress: row.isOwnAddress === 1,
    isKnown: row.isKnown === 1,
  };
}

export async function listLessons(
  database: D1Database,
  mailboxId: MailboxId,
): Promise<SpamLesson[]> {
  const recent = (isSpam: boolean) => sql`SELECT * FROM (
    SELECT verdict, words FROM ${spamLessons}
    WHERE mailbox_id = ${mailboxId} AND ${isSpam ? sql`verdict = 'spam'` : sql`verdict IN ('ham', 'kept')`}
    ORDER BY taught_at DESC LIMIT ${MAX_LESSONS})`;
  const rows = await drizzle(database).all<{ verdict: Verdict; words: string }>(
    sql`${recent(true)} UNION ALL ${recent(false)}`,
  );
  return rows.map(({ verdict, words }) => ({
    isSpam: verdict === 'spam',
    words: JSON.parse(words) as string[],
  }));
}

/**
 * Guarda o que a pessoa ensinou com mensagens que ela já pôde mudar. Fica o remetente e o resumo das
 * palavras, sem ligação com a mensagem: ela pode ser apagada, e o ensinamento continua.
 */
export async function saveLessons(
  database: D1Database,
  ids: MessageId[],
  verdict: Verdict,
): Promise<void> {
  const db = drizzle(database);
  const rows = await db.all<{
    id: MessageId;
    mailboxId: MailboxId;
    sender: string;
    subject: string;
    text: string;
  }>(sql`
    SELECT m.id, m.mailbox_id AS mailboxId, m.from_address AS sender, m.subject,
      substr(m.text, 1, 5000) AS text
    FROM ${messages} m
    WHERE m.id IN (SELECT value FROM ${valuesOf(ids)}) AND m.is_unreadable = 0
      AND NOT EXISTS (SELECT 1 FROM ${outbox} o WHERE o.message_id = m.id)
    ORDER BY m.received_at DESC LIMIT ${MAX_TAUGHT}
  `);
  if (rows.length === 0) return;
  const lessons = rows.map(({ subject, text, ...row }) => ({
    ...row,
    words: JSON.stringify(listWords(subject, text)),
  }));
  const taughtIn = valuesOf([...new Set(rows.map(({ mailboxId }) => mailboxId))]);
  // Arquivar não desmente um "não é spam" de antes.
  await db.batch([
    db.insert(spamLessons).select(sql`
      SELECT ${field('id')}, ${field('mailboxId')}, ${verdict}, ${field('sender')},
        ${field('words')}, ${Date.now()}
      FROM ${valuesOf(lessons)} WHERE true
      ON CONFLICT (message_id) DO UPDATE SET verdict = excluded.verdict, taught_at = excluded.taught_at
        WHERE excluded.verdict <> 'kept' OR verdict <> 'ham'
    `),
    // As guardadas sem ninguém pedir são muitas, e só as recentes são lidas.
    db.delete(spamLessons).where(sql`verdict = 'kept' AND message_id IN (
      SELECT message_id FROM (
        SELECT message_id, row_number() OVER (PARTITION BY mailbox_id ORDER BY taught_at DESC) AS place
        FROM ${spamLessons}
        WHERE verdict = 'kept' AND mailbox_id IN (SELECT value FROM ${taughtIn})
      ) WHERE place > ${MAX_LESSONS})`),
  ]);
}

export async function saveSpamLevel(
  database: D1Database,
  actor: User,
  mailbox: { id: MailboxId; name: string },
  level: SpamLevel,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db
      .update(mailboxes)
      .set({ spamLevel: level })
      .where(sql`id = ${mailbox.id} AND spam_level <> ${level}`),
    activityRecordIfChanged(database, actor, {
      kind: 'mailbox_spam_level_changed',
      mailbox: mailbox.name,
      level,
    }),
  ]);
}
