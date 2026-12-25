import type { UserId } from '@andoriko/contracts';
import { sql, type SQL } from 'drizzle-orm';

import { messageRecipients } from '../../db/schema';

/**
 * O envio da linha `o` de `outbox` falhou, ficou em dúvida ou foi devolvido. A devolução de uma cópia
 * oculta só conta para quem enviou: para os outros, ela diria que a cópia existe.
 */
export const hasSendProblem = (userId: UserId): SQL =>
  sql`(o.status IN ('failed', 'unknown') OR EXISTS (SELECT 1 FROM ${messageRecipients} p
    WHERE p.message_id = o.message_id AND p.delivery_status = 'bounced'
      AND (p.kind <> 'bcc' OR o.user_id = ${userId})))`;
