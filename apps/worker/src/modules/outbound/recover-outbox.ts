import type { Env } from '../../env';
import { notifyMailboxes } from '../live/live.service';
import { closeStale, listOverdue } from './outbound.repository';

const MINUTE = 60_000;
/** Mais do que uma execução da fila pode durar: antes disso, a resposta ainda pode chegar. */
const MAX_SENDING = 20 * MINUTE;
const GRACE = 15 * MINUTE;
/** Depois disso, sair sem avisar seria pior do que falhar. */
const MAX_OVERDUE = 24 * 60 * MINUTE;
/** Limite de avisos em um envio só. O resto fica para a próxima passada. */
const QUEUE_BATCH = 100;

/** Encerra os envios interrompidos e devolve para a fila o que devia ter saído. */
export async function recoverOutbox(env: Env, now: number): Promise<void> {
  const closed = await closeStale(
    env.DB,
    { interruptedBefore: now - MAX_SENDING, expiredBefore: now - MAX_OVERDUE },
    now,
  );
  await notifyMailboxes(env, closed);
  const overdue = await listOverdue(env.DB, now - GRACE, QUEUE_BATCH);
  if (overdue.length === 0) return;
  await env.OUTBOUND.sendBatch(overdue.map((messageId) => ({ body: { messageId } })));
  console.warn(`Envios devolvidos para a fila: ${overdue.length.toString()}`);
}
