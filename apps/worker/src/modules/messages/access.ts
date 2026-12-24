import type { UserId } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';

import { mailboxMembers } from '../../db/schema';

/**
 * Única regra de acesso a mensagens: quem é membro da caixa vê o que está nela. Toda consulta que
 * lê ou altera mensagem a pedido de alguém usa esta condição.
 */
export function isAccessibleTo(userId: UserId, table: string): SQL {
  return sql`${sql.raw(table)}.mailbox_id IN
    (SELECT mailbox_id FROM ${mailboxMembers} WHERE user_id = ${userId})`;
}
