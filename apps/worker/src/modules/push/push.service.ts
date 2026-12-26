import type { MailboxId, MessageId, PushLocale, ThreadId, UserId } from '@andoriko/contracts';

import { loadConfig, type Config } from '../../config';
import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { deleteEndpoint, listAdminDevices, listDevices, type PushDevice } from './push.repository';
import { sendPush } from './send-push';

/** O aviso inteiro precisa caber em 4 KB, e a tela mostra bem menos que isto. */
const MAX_TEXT = 200;

const TEXTS: Record<
  PushLocale,
  { newMessage: string; noSubject: string; backupFailed: string; backupAction: string }
> = {
  'pt-BR': {
    newMessage: 'Mensagem nova',
    noSubject: '(sem assunto)',
    backupFailed: 'O backup falhou',
    backupAction: 'Abra para ver o motivo e tentar de novo.',
  },
  en: {
    newMessage: 'New message',
    noSubject: '(no subject)',
    backupFailed: 'The backup failed',
    backupAction: 'Open to see why and try again.',
  },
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
function build(tag: string, url: string, title: string, body?: string) {
  return {
    notification: {
      title,
      ...(body !== undefined && { body }),
      icon: '/icons/icon-192.png',
      tag,
      data: { onActionClick: { default: { operation: 'focusLastFocusedOrOpen', url } } },
    },
  };
}

function describe(message: ArrivedMessage, { locale, showsContent }: PushDevice) {
  const { newMessage, noSubject } = TEXTS[locale];
  const hasContent = showsContent && message.sender !== '';
  return build(
    message.id,
    `/?thread=${message.threadId}`,
    hasContent ? message.sender.slice(0, MAX_TEXT) : newMessage,
    hasContent ? message.subject.slice(0, MAX_TEXT) || noSubject : undefined,
  );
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
  content: ReturnType<typeof build>,
): Promise<void> {
  try {
    const result = await sendPush(config, device, content);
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
        .map((device) => notifyDevice(env, config, device, describe(message, device))),
    );
  } catch (error) {
    console.error('Falha ao avisar os aparelhos', toLoggableError(error));
  }
}

/** Avisa os aparelhos do dono e dos admins, mesmo com a tela aberta. Também nunca falha. */
export async function notifyBackupFailure(env: Env): Promise<void> {
  try {
    const devices = await listAdminDevices(env.DB, Date.now());
    const config = loadConfig(env);
    await Promise.all(
      devices.map((device) => {
        const { backupFailed, backupAction } = TEXTS[device.locale];
        const content = build('backup', '/settings/backup', backupFailed, backupAction);
        return notifyDevice(env, config, device, content);
      }),
    );
  } catch (error) {
    console.error('Falha ao avisar do backup', toLoggableError(error));
  }
}
