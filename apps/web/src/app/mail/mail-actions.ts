import { inject, Injectable } from '@angular/core';
import {
  MAX_CHANGED_MESSAGES,
  type FilterActions,
  type FilterId,
  type MailView,
  type MessageChange,
  type MessageChangeResult,
  type MessageId,
  type MessageRow,
  type MessageTarget,
  type ThreadId,
} from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import type { Messages } from '../i18n/pt-br';
import { MailApi, type MailQuery } from './mail-api';
import { MailList } from './mail-list';
import { Mailboxes } from './mailboxes';

type Undo = MessageChangeResult['undo'];

/** A estrela fica de fora: ela se desfaz nela mesma. */
type AnnouncedChange = Exclude<MessageChange, { isStarred: boolean }>;

function describeChange(change: AnnouncedChange, count: number | 'all', texts: Messages): string {
  const { mailDone } = texts;
  if ('folder' in change) return mailDone[change.folder](count);
  return change.isRead ? mailDone.read(count) : mailDone.unread(count);
}

/** Muda mensagens na hora, com desfazer. */
@Injectable({ providedIn: 'root' })
export class MailActions {
  private readonly api = inject(MailApi);
  private readonly list = inject(MailList);
  private readonly mailboxes = inject(Mailboxes);
  private readonly snackbar = inject(SnackbarService);
  private readonly messages = inject(I18n).messages;

  /** Marca só a mensagem mais recente da conversa, e desmarca todas. */
  async toggleStar(row: MessageRow): Promise<void> {
    const query = this.list.openQuery;
    if (query === undefined) return;
    const change = { isStarred: !row.isStarred };
    const target: MessageTarget = row.isStarred
      ? { threadIds: [row.threadId], view: query.view }
      : { messageIds: [row.id] };
    await this.run(change, [row], [target], 1);
  }

  /** Aplica às conversas selecionadas. */
  async changeSelected(change: MessageChange): Promise<void> {
    const query = this.list.openQuery;
    const rows = this.list.selected();
    if (query === undefined || rows.length === 0) return;
    const isWhole = this.list.isWholeSelected();
    const targets = isWhole ? [this.wholeList(query)] : this.threadsOf(rows, query);
    this.list.clearSelection();
    await this.run(change, rows, targets, isWhole ? 'all' : rows.length);
  }

  /** Muda a conversa aberta, esteja ela na lista ou não. */
  async changeThread(threadId: ThreadId, view: MailView, change: MessageChange): Promise<void> {
    await this.run(change, this.rowsOf(threadId), [{ threadIds: [threadId], view }], 1);
  }

  /** Muda também o que já chegou e combina com um filtro salvo. */
  async applyFilter(
    filterId: FilterId,
    { folder, isRead, isStarred }: FilterActions,
  ): Promise<void> {
    // A pasta por último: na lixeira, o filtro não alcança mais a mensagem.
    const changes: MessageChange[] = [
      ...(isRead ? [{ isRead }] : []),
      ...(isStarred ? [{ isStarred }] : []),
      ...(folder === null ? [] : [{ folder }]),
    ];
    const undo: Undo = [];
    let isDone = true;
    this.list.startChange();
    for (const change of changes) {
      isDone = isDone && (await this.send(change, [{ filterId }], undo));
    }
    this.list.endChange();
    void this.list.refresh();
    void this.mailboxes.refresh();
    const { filters, mailDone } = this.messages();
    const answer = await this.snackbar.undo(isDone ? filters.applied : filters.partlyApplied, {
      label: mailDone.undo,
      intent: isDone ? 'neutral' : 'danger',
    });
    if (answer === 'undo') await this.revert(undo, [], Symbol('nenhuma lista'));
  }

  /** Ao abrir: sem aviso, porque a pessoa não pediu para mudar nada. */
  async markOpened(threadId: ThreadId, messageIds: MessageId[]): Promise<void> {
    if (messageIds.length === 0) return;
    this.list.apply({ isRead: true }, this.rowsOf(threadId));
    // Se falhar, a conversa só continua como não lida no servidor.
    this.list.startChange();
    await this.send({ isRead: true }, [{ messageIds }], []);
    // A lista pode ter chegado durante a mudança, ainda com a conversa não lida.
    const unread = this.rowsOf(threadId).filter((row) => row.unreadCount > 0);
    if (unread.length > 0) this.list.apply({ isRead: true }, unread);
    this.list.endChange();
    void this.mailboxes.refresh();
  }

  private rowsOf(threadId: ThreadId): MessageRow[] {
    return this.list.rows().filter((row) => row.threadId === threadId);
  }

  private wholeList({ view, mailboxId }: MailQuery): MessageTarget {
    // Só o que a pessoa já podia ver: o que chegou depois fica como está.
    const until = Math.max(...this.list.rows().map((row) => row.receivedAt));
    return { view, ...(mailboxId && { mailboxId }), until };
  }

  private threadsOf(rows: readonly MessageRow[], { view }: MailQuery): MessageTarget[] {
    const threadIds = rows.map((row) => row.threadId);
    const targets: MessageTarget[] = [];
    for (let start = 0; start < threadIds.length; start += MAX_CHANGED_MESSAGES) {
      targets.push({ threadIds: threadIds.slice(start, start + MAX_CHANGED_MESSAGES), view });
    }
    return targets;
  }

  private async run(
    change: MessageChange,
    rows: readonly MessageRow[],
    targets: readonly MessageTarget[],
    count: number | 'all',
  ): Promise<void> {
    this.list.startChange();
    const wasRefreshing = this.list.dropRefresh();
    const { load } = this.list;
    this.list.apply(change, rows);
    if (count !== 'all') this.list.refill();

    const undo: Undo = [];
    const isDone = await this.send(change, targets, undo);
    this.list.endChange();
    // A lista lida durante a mudança, ou a de uma pasta inteira, pode não mostrar o resultado.
    if (!isDone || wasRefreshing || count === 'all' || load !== this.list.load) {
      void this.list.refresh();
    }
    void this.mailboxes.refresh();

    const texts = this.messages();
    if (undo.length === 0) {
      if (!isDone) this.snackbar.show(texts.mailDone.failed, { intent: 'danger' });
      return;
    }
    if ('isStarred' in change) return;
    const answer = await this.snackbar.undo(
      isDone ? describeChange(change, count, texts) : texts.mailDone.partial,
      { label: texts.mailDone.undo, intent: isDone ? 'neutral' : 'danger' },
    );
    if (answer === 'undo') await this.revert(undo, rows, load);
  }

  /** Repete enquanto houver mais do que cabe em um pedido. Guarda em `undo` o que já mudou. */
  private async send(
    change: MessageChange,
    targets: readonly MessageTarget[],
    undo: Undo,
  ): Promise<boolean> {
    try {
      for (const target of targets) {
        let hasMore = true;
        while (hasMore) {
          const result = await this.api.change({ change, target });
          undo.push(...result.undo);
          ({ hasMore } = result);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private async revert(
    undo: Undo,
    before: readonly MessageRow[],
    load: symbol | undefined,
  ): Promise<void> {
    // Na mesma lista, as linhas voltam sem perder a posição da rolagem.
    const isSameList = load === this.list.load;
    this.list.startChange();
    if (isSameList) this.list.restore(before);
    try {
      for (const request of undo) await this.api.change(request);
      if (!isSameList || load !== this.list.load) void this.list.refresh();
    } catch {
      this.snackbar.show(this.messages().mailDone.undoFailed, { intent: 'danger' });
      void this.list.refresh();
    } finally {
      this.list.endChange();
    }
    void this.mailboxes.refresh();
  }
}
