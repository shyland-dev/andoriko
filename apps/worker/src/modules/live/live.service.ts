import type { MailboxId, UserId } from '@andoriko/contracts';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { listMembers } from '../mailboxes/mailboxes.repository';

/**
 * Avisa quem acessa as caixas. Nunca falha: a mudança já foi gravada, e sem o aviso a tela só
 * demora mais a mostrar.
 */
export async function notifyMailboxes(
  env: Env,
  mailboxIds: readonly MailboxId[],
  changedBy?: string,
): Promise<void> {
  if (mailboxIds.length === 0) return;
  try {
    const members = await listMembers(env.DB, mailboxIds);
    await Promise.all(members.map((userId) => env.LIVE.getByName(userId).notify(changedBy)));
  } catch (error) {
    console.error('Falha ao avisar as telas abertas', toLoggableError(error));
  }
}

/** Avisa as telas de uma pessoa. Também nunca falha. */
export async function notifyUser(env: Env, userId: UserId, changedBy?: string): Promise<void> {
  try {
    await env.LIVE.getByName(userId).notify(changedBy);
  } catch (error) {
    console.error('Falha ao avisar as telas abertas', toLoggableError(error));
  }
}
