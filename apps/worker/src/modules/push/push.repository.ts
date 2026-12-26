import type { MailboxId, PushDeviceRequest, PushState, UserId } from '@andoriko/contracts';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { mailboxes, mailboxMembers, pushDevices, sessions, users } from '../../db/schema';

export interface PushDevice extends PushDeviceRequest {
  sessionId: string;
  userId: UserId;
}

export async function findDevice(
  database: D1Database,
  sessionId: string,
): Promise<PushState['device']> {
  const [device] = await drizzle(database)
    .select({
      endpoint: pushDevices.endpoint,
      showsContent: pushDevices.showsContent,
      locale: pushDevices.locale,
    })
    .from(pushDevices)
    .where(eq(pushDevices.sessionId, sessionId));
  return device ?? null;
}

/** O endereço é do navegador: se outra sessão dele já o usava, passa a ser desta. */
export async function saveDevice(
  database: D1Database,
  sessionId: string,
  device: PushDeviceRequest,
): Promise<void> {
  const db = drizzle(database);
  await db.batch([
    db
      .delete(pushDevices)
      .where(or(eq(pushDevices.sessionId, sessionId), eq(pushDevices.endpoint, device.endpoint))),
    db.insert(pushDevices).values({ sessionId, ...device }),
  ]);
}

export async function deleteDevice(database: D1Database, sessionId: string): Promise<void> {
  await drizzle(database).delete(pushDevices).where(eq(pushDevices.sessionId, sessionId));
}

/** Só apaga se o endereço ainda for este: o aparelho pode ter acabado de se inscrever de novo. */
export async function deleteEndpoint(database: D1Database, endpoint: string): Promise<void> {
  await drizzle(database).delete(pushDevices).where(eq(pushDevices.endpoint, endpoint));
}

const DEVICE = {
  sessionId: pushDevices.sessionId,
  userId: sessions.userId,
  endpoint: pushDevices.endpoint,
  p256dh: pushDevices.p256dh,
  auth: pushDevices.auth,
  showsContent: pushDevices.showsContent,
  locale: pushDevices.locale,
};

/** Aparelhos do dono e dos admins, com a sessão ainda aberta. */
export async function listAdminDevices(database: D1Database, now: number): Promise<PushDevice[]> {
  return drizzle(database)
    .select(DEVICE)
    .from(pushDevices)
    .innerJoin(sessions, eq(sessions.id, pushDevices.sessionId))
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        inArray(users.role, ['owner', 'admin']),
        isNull(users.disabledAt),
        gt(sessions.expiresAt, now),
      ),
    );
}

/** Aparelhos de quem acessa a caixa agora, com a sessão ainda aberta. */
export async function listDevices(
  database: D1Database,
  mailboxId: MailboxId,
  now: number,
): Promise<PushDevice[]> {
  return drizzle(database)
    .select(DEVICE)
    .from(pushDevices)
    .innerJoin(sessions, eq(sessions.id, pushDevices.sessionId))
    .innerJoin(mailboxMembers, eq(mailboxMembers.userId, sessions.userId))
    .innerJoin(mailboxes, eq(mailboxes.id, mailboxMembers.mailboxId))
    .where(
      and(
        eq(mailboxMembers.mailboxId, mailboxId),
        gt(sessions.expiresAt, now),
        isNull(mailboxes.deletesAt),
      ),
    );
}
