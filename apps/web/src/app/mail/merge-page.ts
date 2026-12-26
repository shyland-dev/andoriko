import type { MessagePage, MessageRow } from '@andoriko/contracts';

export interface MergedRows {
  rows: MessageRow[];
  nextCursor: string | null;
  /** Conversas que não estavam na lista, ou que subiram com mensagem nova. */
  arrived: number;
}

function isOlder(row: MessageRow, than: MessageRow): boolean {
  return (
    row.receivedAt < than.receivedAt || (row.receivedAt === than.receivedAt && row.id < than.id)
  );
}

/**
 * Atualiza o começo da lista com a primeira página lida agora, sem descartar o que a pessoa já
 * carregou abaixo dela.
 */
export function mergeFirstPage(
  rows: readonly MessageRow[],
  cursor: string | null,
  page: MessagePage,
): MergedRows {
  const [newest] = rows;
  const known = new Set(rows.map(({ id }) => id));
  const arrived = page.messages.filter(
    (row) =>
      row.unreadCount > 0 &&
      !known.has(row.id) &&
      (newest === undefined || row.receivedAt >= newest.receivedAt),
  ).length;

  const last = page.messages.at(-1);
  const inPage = new Set(page.messages.map(({ threadId }) => threadId));
  const touches = rows.some(({ threadId }) => inPage.has(threadId));
  // Sem nada em comum, haveria um buraco entre a página e o que estava carregado.
  if (page.nextCursor === null || last === undefined || !touches) {
    return { rows: page.messages, nextCursor: page.nextCursor, arrived };
  }
  const older = rows.filter((row) => !inPage.has(row.threadId) && isOlder(row, last));
  return {
    rows: [...page.messages, ...older],
    nextCursor: older.length > 0 ? cursor : page.nextCursor,
    arrived,
  };
}
