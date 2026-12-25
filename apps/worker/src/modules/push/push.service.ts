import type { MailboxId, MessageId, PushLocale, ThreadId, UserId } from '@andoriko/contracts';

import { loadConfig, type Config } from '../../config';
import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { deleteEndpoint, listDevices, type PushDevice } from './push.repository';
import { sendPush } from './send-push';

/** O aviso inteiro precisa caber em 4 KB, e a tela mostra bem menos que isto. */
const MAX_TEXT = 200;

const TEXTS: Record<PushLocale, { newMessage: string; noSubject: string }> = {
  'pt-BR': { newMessage: 'Mensagem nova', noSubject: '(sem assunto)' },
  en: { newMessage: 'New message', noSubject: '(no subject)' },
};

export interface ArrivedMessage {
  id: MessageId;
  mailboxId: MailboxId;
  threadId: ThreadId;
  /** Vazio quando a mensagem não pôde ser lida. */
  sender: string;
  subject: string;
}

/** O formato é o que o service worker do Angular espera. */
function describe(message: ArrivedMessage, { locale, showsContent }: PushDevice) {
  const { newMessage, noSubject } = TEXTS[locale];
  const hasContent = showsContent && message.sender !== '';
  return {
    notification: {
      title: hasContent ? message.sender.slice(0, MAX_TEXT) : newMessage,
      ...(hasContent && { body: message.subject.slice(0, MAX_TEXT) || noSubject }),
      icon: '/icons/icon-192.png',
      tag: message.id,
      data: {
        onActionClick: {
          default: { operation: 'focusLastFocusedOrOpen', url: `/?thread=${message.threadId}` },
        },
      },
    },
  };
}

/** Sessões com o Andoriko na tela agora. Se não der para saber, o aviso sai. */
async function listWatching(env: Env, userId: UserId): Promise<string[]> {
  try {
    return await env.LIVE.getByName(userId).listWatching();
  } catch (error) {
    console.error('Falha ao ver as telas abertas', toLoggableError(error));
    return [];
  }
}

async function notifyDevice(
  env: Env,
  config: Config,
  device: PushDevice,
  message: ArrivedMessage,
): Promise<void> {
  try {
    const result = await sendPush(config, device, describe(message, device));
    if (result === 'gone') await deleteEndpoint(env.DB, device.endpoint);
  } catch (error) {
    console.error('Falha ao avisar um aparelho', toLoggableError(error));
  }
}

/** Avisa os aparelhos de quem acessa a caixa. Nunca falha: a mensagem já foi gravada. */
export async function notifyDevices(env: Env, message: ArrivedMessage): Promise<void> {
  try {
    const devices = await listDevices(env.DB, message.mailboxId, Date.now());
    if (devices.length === 0) return;
    const users = [...new Set(devices.map(({ userId }) => userId))];
    const lists = await Promise.all(users.map((userId) => listWatching(env, userId)));
    const watching = new Set(lists.flat());
    const config = loadConfig(env);
    await Promise.all(
      devices
        .filter(({ sessionId }) => !watching.has(sessionId))
        .map((device) => notifyDevice(env, config, device, message)),
    );
  } catch (error) {
    console.error('Falha ao avisar os aparelhos', toLoggableError(error));
  }
}
