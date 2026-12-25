import { recipientAddressSchema, type Correspondent, type UserId } from '@andoriko/contracts';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { mailboxMembers, messageRecipients, messages, outbox } from '../../db/schema';
import { isAccessibleTo } from './access';
import { valuesOf } from './messages.repository';

const FOLDERS = ['inbox', 'archive', 'sent'];
/** Por pasta de cada caixa. O bastante para sugerir, sem ler anos de mensagens. */
const MAX_MESSAGES = 1_000;
const MAX_CORRESPONDENTS = 500;
const MAX_NAME = 200;

/** Quem a pessoa mais escreve vem antes de quem só escreve para ela. */
export async function listCorrespondents(
  database: D1Database,
  userId: UserId,
): Promise<Correspondent[]> {
  const rows = await drizzle(database).all<Correspondent>(sql`
    WITH recent AS (
      SELECT m.id, m.from_name, m.from_address, m.received_at, o.message_id, o.user_id
      FROM ${mailboxMembers} mm JOIN ${valuesOf(FOLDERS)} f
      JOIN ${messages} m ON m.id IN (
        SELECT c.id FROM ${messages} c WHERE c.mailbox_id = mm.mailbox_id AND c.folder = f.value
        ORDER BY c.received_at DESC LIMIT ${MAX_MESSAGES}
      )
      LEFT JOIN ${outbox} o ON o.message_id = m.id
      WHERE mm.user_id = ${userId} AND ${isAccessibleTo(userId, 'm')}
    ), people AS (
      SELECT r.name, r.address, recent.received_at, 1 AS is_written
      FROM recent JOIN ${messageRecipients} r ON r.message_id = recent.id
      WHERE recent.message_id IS NOT NULL
        -- Em uma caixa compartilhada, a cópia oculta só é conhecida por quem enviou.
        AND (r.kind IN ('to', 'cc') OR (r.kind = 'bcc' AND recent.user_id = ${userId}))
      UNION ALL
      SELECT from_name, from_address, received_at, 0 FROM recent
      WHERE message_id IS NULL
        AND from_address NOT LIKE 'no-reply%' AND from_address NOT LIKE 'noreply%'
    )
    -- O nome é o mais recente que não está vazio: o SQLite o tira da linha do max().
    SELECT name, address, max(iif(name IN ('', address), 0, received_at)) AS named_at
    FROM people GROUP BY lower(address)
    ORDER BY sum(is_written) DESC, count(*) DESC, lower(address) LIMIT ${MAX_CORRESPONDENTS}
  `);
  return rows
    .filter(({ address }) => recipientAddressSchema.safeParse(address).success)
    .map(({ name, address }) => ({
      name: name === address ? '' : name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME),
      address,
    }));
}
