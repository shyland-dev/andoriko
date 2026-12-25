import type { Env } from '../../env';
import { rawKeyOf } from '../inbound/inbound.service';
import { listMessageFiles } from '../messages/message-files';
import {
  deleteMailbox,
  deleteMessages,
  findExpiredMailbox,
  listMessagesOf,
} from './managed-mailboxes.repository';

/** Mensagens por passada do cron. Uma caixa grande leva várias, sem passar dos limites do Worker. */
const BATCH = 200;
/** O R2 apaga até mil arquivos por chamada. */
const MAX_KEYS = 1_000;

/**
 * Apaga uma caixa vencida, em partes. Os arquivos saem antes do registro: se o R2 falhar, a próxima
 * passada tenta de novo com as mesmas mensagens.
 */
export async function removeExpiredMailboxes(env: Env, now: number): Promise<void> {
  const mailbox = await findExpiredMailbox(env.DB, now);
  if (mailbox === undefined) return;
  const ids = await listMessagesOf(env.DB, mailbox.id, BATCH);
  const files = await Promise.all(ids.map((id) => listMessageFiles(env.RAW, id)));
  const keys = [...files.flat(), ...ids.map(rawKeyOf)];
  for (let start = 0; start < keys.length; start += MAX_KEYS) {
    await env.RAW.delete(keys.slice(start, start + MAX_KEYS));
  }
  if (ids.length > 0) await deleteMessages(env.DB, mailbox.id, ids);
  if (ids.length < BATCH) await deleteMailbox(env.DB, mailbox);
}
