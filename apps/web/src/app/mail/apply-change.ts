import type { Folder, MailView, MessageChange, MessageRow } from '@andoriko/contracts';

/** `all` e `starred` atravessam as pastas, menos estas. */
const OUTSIDE: readonly Folder[] = ['scheduled', 'spam', 'trash'];

function isInView(row: MessageRow, view: MailView): boolean {
  if (view === 'all') return !OUTSIDE.includes(row.folder);
  if (view === 'starred') return row.isStarred && !OUTSIDE.includes(row.folder);
  return row.folder === view;
}

function changeRow(row: MessageRow, change: MessageChange): MessageRow {
  if ('isRead' in change) return { ...row, unreadCount: change.isRead ? 0 : row.messageCount };
  // Uma enviada não vai para a entrada nem para o arquivo: ela fica onde está.
  const stays = 'folder' in change && row.folder === 'sent' && !OUTSIDE.includes(change.folder);
  return stays ? row : { ...row, ...change };
}

/** Como a lista fica depois da mudança: linhas alteradas, sem as que saíram dela. */
export function applyChange(
  rows: readonly MessageRow[],
  changed: ReadonlySet<MessageRow>,
  change: MessageChange,
  view: MailView,
): MessageRow[] {
  return rows
    .map((row) => (changed.has(row) ? changeRow(row, change) : row))
    .filter((row) => isInView(row, view));
}

/** Devolve as linhas como eram antes, na posição de cada uma. */
export function restoreRows(
  rows: readonly MessageRow[],
  before: readonly MessageRow[],
): MessageRow[] {
  const restored = new Set(before.map((row) => row.threadId));
  return [...rows.filter((row) => !restored.has(row.threadId)), ...before].sort(
    (a, b) => b.receivedAt - a.receivedAt || (a.id < b.id ? 1 : -1),
  );
}
