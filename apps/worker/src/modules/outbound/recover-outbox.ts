import type { Env } from '../../env';
import { notifyMailboxes } from '../live/live.service';
import { closeStale, listDue } from './outbound.repository';
import { QUEUE_AHEAD } from './outbound.service';

const MINUTE = 60_000;
/** Mais do que uma execução da fila pode durar: antes disso, a resposta ainda pode chegar. */
const MAX_SENDING = 20 * MINUTE;
const GRACE = 15 * MINUTE;
/** Depois disso, sair sem avisar seria pior do que falhar. */
const MAX_OVERDUE = 24 * 60 * MINUTE;
/** Limite de avisos em um envio só. */
const QUEUE_BATCH = 100;
/** O resto fica para a próxima passada. */
const MAX_QUEUED = 1_000;

/**
 * Encerra os envios interrompidos e põe na fila o que sai até a próxima passada, ou já devia ter
 * saído. Um aviso repetido não faz mal: só um deles consegue enviar.
 */
export async function recoverOutbox(env: Env, now: number): Promise<void> {
  const closed = await closeStale(
    env.DB,
    { interruptedBefore: now - MAX_SENDING, expiredBefore: now - MAX_OVERDUE },
    now,
  );
  await notifyMailboxes(env, closed);
  const due = await listDue(env.DB, now + QUEUE_AHEAD, MAX_QUEUED);
  for (let start = 0; start < due.length; start += QUEUE_BATCH) {
    await env.OUTBOUND.sendBatch(
      due.slice(start, start + QUEUE_BATCH).map(({ id, sendAt }) => ({
        body: { messageId: id },
        ...(sendAt > now && { delaySeconds: Math.ceil((sendAt - now) / 1_000) }),
      })),
    );
  }
  const overdue = due.filter(({ sendAt }) => sendAt < now - GRACE).length;
  if (overdue > 0) console.warn(`Envios devolvidos para a fila: ${overdue.toString()}`);
}
