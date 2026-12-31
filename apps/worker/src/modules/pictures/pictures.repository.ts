import type { MailboxId, PictureId, User, UserId } from '@andoriko/contracts';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import {
  addresses,
  mailboxes,
  mailboxMembers,
  messages,
  outbox,
  removedFiles,
  users,
} from '../../db/schema';
import { activityRecordIfChanged } from '../audit/audit.repository';

export const PICTURE_PREFIX = 'pictures/';

/**
 * Anota a foto de quem combina com `where`, para o cron apagá-la do R2. Vai no mesmo lote do comando
 * que tira a foto do banco, antes dele.
 */
export function discardPicture(
  database: D1Database,
  table: typeof users | typeof mailboxes,
  where: SQL | undefined,
) {
  return drizzle(database).insert(removedFiles).select(sql`
    SELECT ${PICTURE_PREFIX} || ${table.picture} FROM ${table}
    WHERE ${and(sql`${table.picture} IS NOT NULL`, where)}
  `);
}

/** Troca ou tira a foto da pessoa. Devolve `false` se nada mudou. */
export async function changeUserPicture(
  database: D1Database,
  userId: UserId,
  picture: PictureId | null,
): Promise<boolean> {
  const where = and(eq(users.id, userId), sql`${users.picture} IS NOT ${picture}`);
  const [, updated] = await drizzle(database).batch([
    discardPicture(database, users, where),
    drizzle(database).update(users).set({ picture }).where(where),
  ]);
  return updated.meta.changes > 0;
}

/** O mesmo para uma caixa aberta, com registro nas atividades. */
export async function changeMailboxPicture(
  database: D1Database,
  actor: User,
  { id, name }: { id: MailboxId; name: string },
  picture: PictureId | null,
): Promise<boolean> {
  const kind = picture === null ? 'mailbox_picture_removed' : 'mailbox_picture_changed';
  const where = and(
    eq(mailboxes.id, id),
    isNull(mailboxes.deletesAt),
    sql`${mailboxes.picture} IS NOT ${picture}`,
  );
  const [, updated] = await drizzle(database).batch([
    discardPicture(database, mailboxes, where),
    drizzle(database).update(mailboxes).set({ picture }).where(where),
    activityRecordIfChanged(database, actor, { kind, mailbox: name }),
  ]);
  return updated.meta.changes > 0;
}

/**
 * Foto de quem enviou a mensagem, se ela é de uma caixa desta instalação: a da caixa ou, sem ela, a da
 * pessoa que a usa sozinha. O remetente pode ser forjado, então só vale para o que saiu daqui ou passou
 * no DMARC.
 */
export const senderPicture = sql<PictureId | null>`(
  SELECT coalesce(b.picture, (
    SELECT CASE WHEN count(*) = 1 THEN min(u.picture) END
    FROM ${mailboxMembers} mm JOIN ${users} u ON u.id = mm.user_id WHERE mm.mailbox_id = b.id))
  FROM ${addresses} a JOIN ${mailboxes} b ON b.id = a.mailbox_id
  WHERE a.address = lower(${messages}.from_address) AND b.deletes_at IS NULL
    AND (${messages}.dmarc = 'pass'
      OR EXISTS (SELECT 1 FROM ${outbox} o WHERE o.message_id = ${messages}.id)))`;
