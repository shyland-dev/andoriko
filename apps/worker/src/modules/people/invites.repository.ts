import type { Invite, InviteId, User } from '@andoriko/contracts';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { invites, users } from '../../db/schema';
import { activityRecord, activityRecordIfChanged } from '../audit/audit.repository';
import type { NewUser } from '../auth/auth.repository';

const publicInvite = {
  id: invites.id,
  name: invites.name,
  role: invites.role,
  expiresAt: invites.expiresAt,
};

/** Quem convidou precisa continuar podendo convidar: desativar um admin anula os convites dele. */
const isUsable = (now: number) =>
  and(
    gt(invites.expiresAt, now),
    sql`EXISTS (SELECT 1 FROM ${users} c WHERE c.id = ${invites.createdBy}
      AND c.disabled_at IS NULL
      AND (c.role = 'owner' OR (c.role = 'admin' AND ${invites.role} = 'member')))`,
  );

export async function listInvites(database: D1Database, now: number): Promise<Invite[]> {
  return drizzle(database)
    .select(publicInvite)
    .from(invites)
    .where(isUsable(now))
    .orderBy(invites.id);
}

/** Grava o convite e aproveita para apagar os vencidos. */
export async function insertInvite(
  database: D1Database,
  actor: User,
  invite: Invite & { tokenHash: string },
): Promise<void> {
  const db = drizzle(database);
  const { name, role } = invite;
  await db.batch([
    db.delete(invites).where(lte(invites.expiresAt, Date.now())),
    db.insert(invites).values({ ...invite, createdBy: actor.id }),
    activityRecord(database, actor, { kind: 'person_invited', name, role }),
  ]);
}

export async function findInvite(database: D1Database, id: InviteId): Promise<Invite | undefined> {
  const [invite] = await drizzle(database)
    .select(publicInvite)
    .from(invites)
    .where(eq(invites.id, id));
  return invite;
}

export async function deleteInvite(
  database: D1Database,
  actor: User,
  { id, name }: Invite,
): Promise<boolean> {
  const db = drizzle(database);
  const [deleted] = await db.batch([
    db.delete(invites).where(eq(invites.id, id)),
    activityRecordIfChanged(database, actor, { kind: 'invite_cancelled', name }),
  ]);
  return deleted.meta.changes === 1;
}

export async function findUsableInvite(
  database: D1Database,
  tokenHash: string,
  now: number,
): Promise<Invite | undefined> {
  const [invite] = await drizzle(database)
    .select(publicInvite)
    .from(invites)
    .where(and(eq(invites.tokenHash, tokenHash), isUsable(now)));
  return invite;
}

/** Cria a conta e gasta o convite. Devolve `false` se o e-mail existe ou o convite não vale mais. */
export async function acceptInvite(
  database: D1Database,
  tokenHash: string,
  user: NewUser,
): Promise<boolean> {
  const { id, name, email, role, passwordHash, recoveryKeyHash, createdAt } = user;
  const db = drizzle(database);
  const [created] = await db.batch([
    // Na ordem das colunas em `schema.ts`.
    db.insert(users).select(sql`
      SELECT ${id}, ${name}, ${email}, ${passwordHash}, ${recoveryKeyHash}, ${createdAt},
        ${invites.role}, NULL, NULL, NULL, NULL
      FROM ${invites}
      WHERE ${invites.tokenHash} = ${tokenHash} AND ${isUsable(createdAt)}
        AND NOT EXISTS (SELECT 1 FROM ${users} u WHERE u.email = ${email})
    `),
    activityRecordIfChanged(database, user, { kind: 'person_joined', role }),
    db
      .delete(invites)
      .where(
        and(
          eq(invites.tokenHash, tokenHash),
          sql`EXISTS (SELECT 1 FROM ${users} u WHERE u.id = ${id})`,
        ),
      ),
  ]);
  return created.meta.changes === 1;
}
