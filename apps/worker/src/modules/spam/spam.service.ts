import type { Folder, MailboxId, MessageId, SpamReason } from '@andoriko/contracts';
import { judgeSpam, listWords } from '@andoriko/core';

import { toLoggableError } from '../../db/loggable-error';
import type { ReadMessage } from '../messages/read-message';
import { findSenderHistory, listLessons, saveLessons } from './spam.repository';

/** Por que uma mensagem que acabou de chegar vai para o spam. Vazio se ela não vai. */
export async function findSpamReasons(
  database: D1Database,
  mailboxId: MailboxId,
  message: ReadMessage,
): Promise<SpamReason[] | undefined> {
  const { from, recipients, attachments, spf, dkim, dmarc, subject, text } = message;
  const { level, isBlocked, ...history } = await findSenderHistory(
    database,
    mailboxId,
    from.address,
  );
  if (isBlocked) return ['blocked'];
  if (level === 'off') return undefined;
  const signals = {
    ...history,
    ...{ from, spf, dkim, dmarc },
    replyTo: recipients.filter(({ kind }) => kind === 'reply_to').map(({ address }) => address),
    fileNames: attachments.map(({ fileName }) => fileName),
    words: listWords(subject, text),
    lessons: await listLessons(database, mailboxId),
  };
  return judgeSpam(signals, level);
}

const KEPT_IN: readonly Folder[] = ['inbox', 'archive'];

/**
 * Aprende com a pasta que a pessoa escolheu. Desfazer também ensina: vale o último gesto. Mover para
 * a lixeira, ou tirar dela, não diz nada sobre spam.
 */
export async function learnFromMove(
  database: D1Database,
  moved: readonly { id: MessageId; from: Folder }[],
  to: Folder,
): Promise<void> {
  const idsFrom = (folders: readonly Folder[]) =>
    moved.filter(({ from }) => folders.includes(from)).map(({ id }) => id);
  const lessons = [
    ...(to === 'spam' ? [{ verdict: 'spam' as const, ids: idsFrom(KEPT_IN) }] : []),
    ...(KEPT_IN.includes(to) ? [{ verdict: 'ham' as const, ids: idsFrom(['spam']) }] : []),
    ...(to === 'archive' ? [{ verdict: 'kept' as const, ids: idsFrom(['inbox']) }] : []),
  ];
  try {
    for (const { verdict, ids } of lessons) {
      if (ids.length > 0) await saveLessons(database, ids, verdict);
    }
  } catch (error) {
    // A mudança que a pessoa pediu já foi feita.
    console.error('Falha ao aprender com o spam', toLoggableError(error));
  }
}
