import type { Folder, MailView } from '@andoriko/contracts';

/** Na ordem do menu. */
export const MAIL_VIEWS = [
  'inbox',
  'starred',
  'archive',
  'all',
  'spam',
  'trash',
] as const satisfies readonly MailView[];

export const FOLDER_PATHS: Record<MailView, string> = {
  inbox: '',
  starred: 'starred',
  archive: 'archive',
  all: 'all',
  spam: 'spam',
  trash: 'trash',
};

export const FOLDER_ICONS: Record<MailView, string> = {
  inbox: 'inbox',
  starred: 'star',
  archive: 'archive',
  all: 'envelope',
  spam: 'exclamation-octagon',
  trash: 'trash',
};

/** Para onde dá para mover a partir de cada lista, da ação mais comum à menos. */
export const MOVES: Record<MailView, readonly Folder[]> = {
  inbox: ['archive', 'trash', 'spam'],
  starred: ['archive', 'trash', 'inbox', 'spam'],
  archive: ['inbox', 'trash', 'spam'],
  all: ['archive', 'trash', 'inbox', 'spam'],
  spam: ['inbox', 'trash'],
  trash: ['inbox'],
};
