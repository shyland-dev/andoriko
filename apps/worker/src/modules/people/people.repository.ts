import {
  PERSON_DELETION_DAYS,
  type ActivityEvent,
  type DraftId,
  type Person,
  type PersonStatus,
  type Role,
  type User,
  type UserId,
} from '@andoriko/contracts';
import { and, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { drafts, sessions, users } from '../../db/schema';
import { activityRecordIfChanged, SYSTEM } from '../audit/audit.repository';
import { publicUser } from '../auth/auth.repository';
import { discardPicture } from '../pictures/pictures.repository';

const DAY = 24 * 60 * 60_000;
/** Poucas por passada: cada uma tem rascunhos e arquivos para apagar. */
const DELETION_BATCH = 5;

const personFields = { ...publicUser, disabledAt: users.disabledAt, deletesAt: users.deletesAt };

function toPerson({
  disabledAt,
  ...person
}: Omit<Person, 'status'> & { disabledAt: number | null }): Person {
  const status =
    person.deletesAt !== null ? 'deleting' : disabledAt !== null ? 'disabled' : 'active';
  return { ...person, status };
}

export async function listPeople(database: D1Database): Promise<Person[]> {
  const rows = await drizzle(database)
    .select(personFields)
    .from(users)
    .orderBy(sql`${users.name} COLLATE NOCASE`, users.id);
  return rows.map(toPerson);
}

export async function findPerson(database: D1Database, id: UserId): Promise<Person | undefined> {
  const [row] = await drizzle(database).select(personFields).from(users).where(eq(users.id, id));
  return row && toPerson(row);
}

/**
 * Só vale se nada mudou desde a conferência: a pessoa tem o mesmo papel, e quem age ainda pode agir.
 * Dois donos que se rebaixam ao mesmo tempo não deixam a instalação sem dono.
 */
const isUnchanged = (actor: User, person: Person) =>
  and(
    eq(users.id, person.id),
    eq(users.role, person.role),
    sql`EXISTS (SELECT 1 FROM ${users} a
      WHERE a.id = ${actor.id} AND a.role = ${actor.role} AND a.disabled_at IS NULL)`,
  );

/** Devolve `false` se algo mudou no meio do caminho. */
async function changePerson(
  database: D1Database,
  actor: User,
  person: Person,
  values: Partial<typeof users.$inferInsert>,
  event: ActivityEvent,
): Promise<boolean> {
  const db = drizzle(database);
  const [updated] = await db.batch([
    db.update(users).set(values).where(isUnchanged(actor, person)),
    activityRecordIfChanged(database, actor, event),
    db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, person.id),
          inArray(sessions.userId, sql`(SELECT id FROM ${users} WHERE disabled_at IS NOT NULL)`),
        ),
      ),
  ]);
  return updated.meta.changes === 1;
}

export const changeRole = (
  database: D1Database,
  actor: User,
  person: Person,
  role: Role,
): Promise<boolean> =>
  changePerson(
    database,
    actor,
    person,
    { role },
    {
      kind: 'person_role_changed',
      name: person.name,
      role,
    },
  );

/** Desativar e excluir encerram as sessões no mesmo comando. */
export const changeStatus = (
  database: D1Database,
  actor: User,
  person: Person,
  status: PersonStatus,
): Promise<boolean> => {
  const now = Date.now();
  const values = {
    disabledAt: status === 'active' ? null : now,
    deletesAt: status === 'deleting' ? now + PERSON_DELETION_DAYS * DAY : null,
  };
  const event = { kind: 'person_status_changed', name: person.name, status } as const;
  return changePerson(database, actor, person, values, event);
};

/** Quem passou do prazo, com os rascunhos cujos arquivos precisam sair do R2. */
export async function listExpiredPeople(
  database: D1Database,
  now: number,
): Promise<{ id: UserId; name: string; draftIds: DraftId[] }[]> {
  const db = drizzle(database);
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(isNotNull(users.deletesAt), lte(users.deletesAt, now)))
    .limit(DELETION_BATCH);
  return Promise.all(
    people.map(async (person) => {
      const rows = await db
        .select({ id: drafts.id })
        .from(drafts)
        .where(eq(drafts.userId, person.id));
      return { ...person, draftIds: rows.map(({ id }) => id) };
    }),
  );
}

/** As caixas e as mensagens ficam: elas não são da pessoa. Devolve `false` se foi restaurada. */
export async function deletePerson(
  database: D1Database,
  { id, name }: { id: UserId; name: string },
  now: number,
): Promise<boolean> {
  const db = drizzle(database);
  const where = and(eq(users.id, id), lte(users.deletesAt, now));
  const [, deleted] = await db.batch([
    discardPicture(database, users, where),
    db.delete(users).where(where),
    activityRecordIfChanged(database, SYSTEM, { kind: 'person_deleted', name }),
  ]);
  // O D1 conta também o que saiu junto: sessões, rascunhos e vínculos.
  return deleted.meta.changes > 0;
}
