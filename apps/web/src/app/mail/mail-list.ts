import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { MessageChange, MessageRow, ThreadId } from '@andoriko/contracts';

import { applyChange, restoreRows } from './apply-change';
import { MailApi, type MailQuery } from './mail-api';
import { mergeFirstPage } from './merge-page';

export type MailListState = 'loading' | 'ready' | 'offline' | 'failed';

function readFailure(cause: unknown): 'offline' | 'failed' {
  return cause instanceof HttpErrorResponse && cause.status === 0 ? 'offline' : 'failed';
}

/** A lista aberta: linhas carregadas, próxima página e seleção. */
@Injectable({ providedIn: 'root' })
export class MailList {
  private readonly api = inject(MailApi);

  private readonly rowsState = signal<readonly MessageRow[]>([]);
  private readonly stateState = signal<MailListState>('loading');
  private readonly cursor = signal<string | null>(null);
  private readonly refreshingState = signal(false);
  private readonly loadingMoreState = signal(false);
  private readonly moreFailedState = signal(false);
  private readonly selectedIds = signal<ReadonlySet<ThreadId>>(new Set());
  private readonly wholeState = signal(false);
  private query: MailQuery | undefined;
  private currentLoad: symbol | undefined;
  private rangeStart: ThreadId | undefined;
  private changing = 0;
  private needsSync = false;
  private currentSync: symbol | undefined;
  private readonly arrivedState = signal(0);

  readonly rows = this.rowsState.asReadonly();
  /** Quantas conversas chegaram na última sincronização. */
  readonly arrived = this.arrivedState.asReadonly();
  readonly refreshing = this.refreshingState.asReadonly();
  readonly loadingMore = this.loadingMoreState.asReadonly();
  readonly moreFailed = this.moreFailedState.asReadonly();
  readonly hasMore = computed(() => this.cursor() !== null);
  /** Todas as conversas da lista estão selecionadas, inclusive as não carregadas. */
  readonly isWholeSelected = this.wholeState.asReadonly();
  readonly selected = computed(() =>
    this.rowsState().filter((row) => this.selectedIds().has(row.threadId)),
  );
  readonly state = computed<MailListState>(() => {
    // Tudo o que estava carregado saiu da lista, mas ainda há o que ler.
    if (this.rowsState().length === 0 && this.hasMore()) {
      return this.moreFailedState() ? 'failed' : 'loading';
    }
    return this.stateState();
  });

  /** Muda a cada leitura do começo da lista. */
  get load(): symbol | undefined {
    return this.currentLoad;
  }

  get openQuery(): MailQuery | undefined {
    return this.query;
  }

  open(query: MailQuery): Promise<boolean> {
    this.query = query;
    this.rowsState.set([]);
    this.cursor.set(null);
    this.stateState.set('loading');
    this.arrivedState.set(0);
    this.needsSync = false;
    this.clearSelection();
    return this.read(query);
  }

  /** Lê do começo sem esconder o que está na tela. Devolve `false` se não conseguiu. */
  async refresh(): Promise<boolean> {
    if (this.query === undefined) return true;
    if (this.stateState() !== 'ready') return this.open(this.query);
    this.refreshingState.set(true);
    return this.read(this.query);
  }

  /** Traz o que mudou no servidor, sem perder a rolagem nem a seleção. */
  async sync(): Promise<void> {
    this.needsSync = true;
    await this.runSync();
  }

  /** Durante uma mudança, o servidor pode responder como era antes dela. */
  startChange(): void {
    this.changing += 1;
    if (this.currentSync !== undefined) this.needsSync = true;
    this.currentSync = undefined;
  }

  endChange(): void {
    this.changing -= 1;
    void this.runSync();
  }

  async loadMore(): Promise<void> {
    const cursor = this.cursor();
    if (this.query === undefined || cursor === null || this.loadingMoreState()) return;
    const load = this.currentLoad;
    this.moreFailedState.set(false);
    this.loadingMoreState.set(true);
    try {
      const page = await this.api.list(this.query, cursor);
      if (load !== this.currentLoad) return;
      this.rowsState.update((rows) => {
        const known = new Set(rows.map((row) => row.threadId));
        return [...rows, ...page.messages.filter((row) => !known.has(row.threadId))];
      });
      this.cursor.set(page.nextCursor);
      if (this.wholeState()) this.selectLoaded();
    } catch {
      if (load === this.currentLoad) this.moreFailedState.set(true);
    } finally {
      if (load === this.currentLoad) this.loadingMoreState.set(false);
    }
  }

  /** Descarta uma leitura em andamento, que não veria uma mudança feita agora. */
  dropRefresh(): boolean {
    if (!this.refreshingState()) return false;
    this.startLoad();
    return true;
  }

  apply(change: MessageChange, changed: readonly MessageRow[]): void {
    const { query } = this;
    if (query === undefined) return;
    this.rowsState.update((rows) => applyChange(rows, new Set(changed), change, query.view));
  }

  /** Se nada sobrou na tela, busca o que vem depois. */
  refill(): void {
    if (this.rowsState().length === 0) void this.loadMore();
  }

  restore(before: readonly MessageRow[]): void {
    this.rowsState.update((rows) => restoreRows(rows, before));
  }

  isSelected(row: MessageRow): boolean {
    return this.selectedIds().has(row.threadId);
  }

  /** Com `extend`, leva até esta linha a escolha feita na anterior. */
  toggle(row: MessageRow, extend = false): void {
    const isSelected = !this.isSelected(row);
    const rows = this.rowsState();
    const end = rows.indexOf(row);
    const start = extend ? rows.findIndex(({ threadId }) => threadId === this.rangeStart) : -1;
    const range = start < 0 ? [row] : rows.slice(Math.min(start, end), Math.max(start, end) + 1);
    this.wholeState.set(false);
    this.rangeStart = row.threadId;
    this.selectedIds.update((current) => {
      const next = new Set(current);
      for (const { threadId } of range) {
        if (isSelected || start >= 0) next.add(threadId);
        else next.delete(threadId);
      }
      return next;
    });
  }

  selectLoaded(): void {
    this.selectedIds.set(new Set(this.rowsState().map((row) => row.threadId)));
  }

  selectWhole(): void {
    this.selectLoaded();
    this.wholeState.set(true);
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
    this.wholeState.set(false);
    this.rangeStart = undefined;
    void this.runSync();
  }

  private async runSync(): Promise<void> {
    const { query } = this;
    // Com a pasta inteira selecionada, uma conversa nova entraria na seleção sem a pessoa ver.
    if (!this.needsSync || query === undefined || this.changing > 0 || this.wholeState()) return;
    // A busca fica como está: os resultados não podem se mover enquanto a pessoa lê.
    if (query.searchText !== '') {
      this.needsSync = false;
      return;
    }
    if (this.stateState() === 'offline' || this.stateState() === 'failed') {
      await this.open(query);
      return;
    }
    // Ao terminar, a leitura em andamento chama de novo.
    if (this.stateState() === 'loading' || this.refreshingState()) return;

    this.needsSync = false;
    const sync = Symbol('sync');
    const load = this.currentLoad;
    this.currentSync = sync;
    try {
      const page = await this.api.list(query);
      if (sync !== this.currentSync || load !== this.currentLoad) return;
      const merged = mergeFirstPage(this.rowsState(), this.cursor(), page);
      this.rowsState.set(merged.rows);
      if (!this.loadingMoreState()) this.cursor.set(merged.nextCursor);
      this.arrivedState.set(merged.arrived);
    } catch {
      // Sem conexão: ao voltar, chega outro aviso.
    } finally {
      if (sync === this.currentSync) this.currentSync = undefined;
    }
  }

  private startLoad(): symbol {
    const load = Symbol('load');
    this.currentLoad = load;
    this.refreshingState.set(false);
    this.loadingMoreState.set(false);
    this.moreFailedState.set(false);
    return load;
  }

  private async read(query: MailQuery): Promise<boolean> {
    const isRefresh = this.refreshingState();
    const load = this.startLoad();
    this.refreshingState.set(isRefresh);
    try {
      const page = await this.api.list(query);
      if (load !== this.currentLoad) return true;
      this.rowsState.set(page.messages);
      this.cursor.set(page.nextCursor);
      this.stateState.set('ready');
      if (this.wholeState()) this.selectLoaded();
      return true;
    } catch (cause) {
      if (load !== this.currentLoad) return true;
      if (!isRefresh) this.stateState.set(readFailure(cause));
      return false;
    } finally {
      if (load === this.currentLoad) {
        this.refreshingState.set(false);
        if (this.stateState() === 'ready') void this.runSync();
      }
    }
  }
}
