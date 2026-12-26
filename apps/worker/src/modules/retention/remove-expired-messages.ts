import type { Env } from '../../env';
import { notifyMailboxes } from '../live/live.service';
import { forgetRemovedFiles, listRemovedFiles, removeExpired } from './retention.repository';

/** Mensagens por passada do cron. O resto fica para a próxima, sem passar dos limites do Worker. */
export const EXPIRED_PER_PASS = 500;
/** O R2 apaga até mil arquivos por chamada. */
const MAX_KEYS = 1_000;
const MAX_CALLS = 5;

/**
 * Esvazia a lixeira e o spam das caixas que têm prazo. A mensagem sai do banco antes dos arquivos:
 * se o R2 falhar, ela não reaparece pela metade, e a próxima passada apaga o que sobrou.
 */
export async function removeExpiredMessages(env: Env, now: number): Promise<void> {
  const mailboxIds = await removeExpired(env.DB, now, EXPIRED_PER_PASS);
  if (mailboxIds.length > 0) await notifyMailboxes(env, mailboxIds);
  for (let call = 0; call < MAX_CALLS; call += 1) {
    const keys = await listRemovedFiles(env.DB, MAX_KEYS);
    if (keys.length === 0) return;
    await env.RAW.delete(keys);
    await forgetRemovedFiles(env.DB, keys);
  }
}
