import type { MailView, MessageChange, TargetFolder } from '@andoriko/contracts';

import type { Messages } from '../i18n/pt-br';
import { FOLDER_ICONS, MOVES } from './folders';

export interface MailAction {
  label: string;
  icon: string;
  change: MessageChange;
}

function describeMove(view: MailView, folder: TargetFolder, messages: Messages): string {
  const texts = messages.mailActions;
  if (folder === 'inbox' && view === 'spam') return texts.notSpam;
  if (folder === 'inbox' && view === 'trash') return texts.restore;
  return texts[folder];
}

/** O que dá para fazer com conversas de uma lista, do mais comum ao menos. */
export function listChanges(view: MailView, isRead: boolean, messages: Messages): MailAction[] {
  if (MOVES[view].length === 0) return [];
  const [first, second, ...rest] = MOVES[view].map((folder) => ({
    label: describeMove(view, folder, messages),
    icon: FOLDER_ICONS[folder],
    change: { folder },
  }));
  const read = {
    label: isRead ? messages.mailActions.read : messages.mailActions.unread,
    icon: isRead ? 'envelope-open' : 'envelope',
    change: { isRead },
  };
  return [first, second, read, ...rest].filter((action) => action !== undefined);
}
