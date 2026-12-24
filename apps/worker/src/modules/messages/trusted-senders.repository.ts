import type { MessageId, UserId } from '@andoriko/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { messages, trustedSenders } from '../../db/schema';
import { isAccessibleTo } from './access';

/**
 * A pessoa deixou as imagens deste remetente aparecerem sempre. Só vale com DMARC aprovado: sem
 * ele, qualquer um poderia escrever com o endereço de um remetente de confiança.
 */
export const isSenderTrustedBy = (userId: UserId) =>
  sql<boolean>`(messages.dmarc = 'pass' AND EXISTS (
    SELECT 1 FROM ${trustedSenders} t
    WHERE t.user_id = ${userId} AND t.address = messages.from_address))`.mapWith(Boolean);

export async function findSender(database: D1Database, userId: UserId, id: MessageId) {
  const [sender] = await drizzle(database)
    .select({ address: messages.fromAddress, dmarc: messages.dmarc })
    .from(messages)
    .where(and(eq(messages.id, id), isAccessibleTo(userId, 'messages')));
  return sender;
}

export async function trustSender(database: D1Database, userId: UserId, address: string) {
  await drizzle(database)
    .insert(trustedSenders)
    .values({ userId, address, createdAt: Date.now() })
    .onConflictDoNothing();
}

export async function distrustSender(database: D1Database, userId: UserId, address: string) {
  await drizzle(database)
    .delete(trustedSenders)
    .where(and(eq(trustedSenders.userId, userId), eq(trustedSenders.address, address)));
}
