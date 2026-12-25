import type { UserId } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';

import { mailboxes, mailboxMembers } from '../../db/schema';

/**
 * Única regra de acesso a mensagens: quem é membro da caixa vê o que está nela, enquanto a caixa não
 * está em exclusão. O papel da pessoa não conta: administrar não é ler. Toda consulta que
 * lê ou altera mensagem a pedido de alguém usa esta condição.
 */
export function isAccessibleTo(userId: UserId, table: string): SQL {
  return sql`${sql.raw(table)}.mailbox_id IN
    (SELECT mm.mailbox_id FROM ${mailboxMembers} mm JOIN ${mailboxes} b ON b.id = mm.mailbox_id
      WHERE mm.user_id = ${userId} AND b.deletes_at IS NULL)`;
}
