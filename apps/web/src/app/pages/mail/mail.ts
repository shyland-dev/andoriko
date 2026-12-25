import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationSkipped, Router } from '@angular/router';
import {
  mailboxIdSchema,
  MAX_SEARCH_LENGTH,
  threadIdSchema,
  type MailView,
  type MessageChange,
  type MessageRow,
  type TargetFolder,
  type ThreadId,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  CheckboxComponent,
  EmptyStateComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SkeletonComponent,
  SnackbarService,
  SpinnerComponent,
  SplitterComponent,
  VirtualItemDirective,
  VirtualListComponent,
  type ShyVirtualListEvent,
} from '@shyland-dev/ui';
import { filter } from 'rxjs';

import { Commands, type Command } from '../../commands/commands';
import { Compact } from '../../compact';
import { Composer } from '../../compose/composer';
import { Conversation } from '../../conversation/conversation';
import { I18n } from '../../i18n/i18n';
import { Live } from '../../live/live';
import { ActionBar } from '../../mail/action-bar';
import { listChanges } from '../../mail/list-changes';
import { MailActions } from '../../mail/mail-actions';
import { MailList } from '../../mail/mail-list';
import { Mailboxes } from '../../mail/mailboxes';
import { MessageLine } from '../../mail/message-line';

/** As mesmas em todas as listas, para a mão aprender. */
const FOLDER_KEYS: Record<TargetFolder, string> = {
  archive: 'e',
  trash: '#',
  spam: '!',
  inbox: 'i',
};
const READ_KEY = 'u';

const WIDTH_KEY = 'andoriko-list-width';
export const LIST_WIDTH = { min: 28, initial: 38, max: 60 };

function readWidth(): number {
  const width = Number(localStorage.getItem(WIDTH_KEY));
  return width >= LIST_WIDTH.min && width <= LIST_WIDTH.max ? width : LIST_WIDTH.initial;
}

/** Lista de conversas de uma pasta, de uma caixa ou de todas. */
@Component({
  selector: 'app-mail',
  imports: [
    ActionBar,
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    Conversation,
    EmptyStateComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    MessageLine,
    SegmentedComponent,
    SegmentedItemComponent,
    SkeletonComponent,
    SpinnerComponent,
    SplitterComponent,
    VirtualItemDirective,
    VirtualListComponent,
  ],
  templateUrl: './mail.html',
  styleUrl: './mail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mail {
  private readonly actions = inject(MailActions);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly mailboxes = inject(Mailboxes);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackbar = inject(SnackbarService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly field = viewChild.required<string, ElementRef<HTMLInputElement>>('field', {
    read: ElementRef,
  });
  private readonly rows = viewChild(VirtualListComponent);

  /** Vem da rota. */
  readonly view = input.required<MailView>();
  /** Vem do endereço (`?mailbox=`). */
  readonly mailbox = input<string>();
  /** Conversa aberta (`?thread=`). */
  readonly thread = input<string>();

  protected readonly composer = inject(Composer);
  protected readonly list = inject(MailList);
  protected readonly messages = inject(I18n).messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly maxSearchLength = MAX_SEARCH_LENGTH;
  protected readonly searchText = signal('');
  protected readonly searchesEverywhere = signal(false);
  protected readonly onlyUnread = signal(false);

  protected readonly hasNoMailbox = computed(() => this.mailboxes.all()?.length === 0);
  protected readonly mailboxId = computed(() => mailboxIdSchema.safeParse(this.mailbox()).data);
  protected readonly mailboxName = computed(
    () => this.mailboxes.all()?.find(({ id }) => id === this.mailboxId())?.name,
  );
  protected readonly isSearching = computed(() => this.searchText() !== '');
  /** A busca pode sair da pasta aberta. */
  protected readonly shownView = computed<MailView>(() =>
    this.isSearching() && this.searchesEverywhere() ? 'all' : this.view(),
  );

  protected readonly selected = this.list.selected;
  protected readonly hasSelection = computed(() => this.selected().length > 0);
  protected readonly isAllSelected = computed(
    () => this.hasSelection() && this.selected().length === this.list.rows().length,
  );
  /** A API só muda a pasta inteira: com busca ou filtro, vale o que está selecionado. */
  protected readonly canSelectWhole = computed(
    () =>
      this.isAllSelected() &&
      this.list.hasMore() &&
      !this.list.isWholeSelected() &&
      !this.isSearching() &&
      !this.onlyUnread(),
  );

  protected readonly selectionActions = computed(() =>
    listChanges(
      this.shownView(),
      this.selected().some((row) => row.unreadCount > 0),
      this.messages(),
    ),
  );

  protected readonly threadId = computed(() => threadIdSchema.safeParse(this.thread()).data);
  /** No celular, uma coluna por vez. */
  protected readonly onlyPane = computed(() => {
    if (this.threadId() === undefined) return 'start';
    return this.isCompact() ? 'end' : undefined;
  });
  /** Ao lado da conversa, a lista tem quase o espaço de um celular. */
  protected readonly isNarrow = computed(() => this.isCompact() || this.threadId() !== undefined);
  protected readonly listWidth = signal(readWidth());
  protected readonly widthLimits = LIST_WIDTH;

  protected readonly keyOf = (row: MessageRow) => row.threadId;
  protected readonly isSelected = (row: MessageRow) => this.list.isSelected(row);

  constructor() {
    effect(() => {
      const query = {
        view: this.shownView(),
        mailboxId: this.mailboxId(),
        onlyUnread: this.onlyUnread() && !this.isSearching(),
        searchText: this.searchText(),
      };
      untracked(() => {
        void this.list.open(query);
        // Na primeira abertura, o menu já está lendo as caixas.
        if (this.mailboxes.all() !== undefined) void this.mailboxes.refresh();
      });
    });
    const { changes } = inject(Live);
    effect(() => {
      if (changes() > 0) untracked(() => void this.list.sync());
    });
    inject(Commands).register(() => this.commands());
    // Escolher no menu a pasta já aberta sai da busca, que não está no endereço. Com uma conversa
    // aberta, a navegação repetida é um clique nela mesma.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.threadId() === undefined) this.resetSearch();
      });
  }

  /** Mostra a caixa ou a pasta só quando a lista mistura mais de uma. */
  protected originsOf(row: MessageRow): string[] {
    const mailboxes = this.mailboxes.all() ?? [];
    const origins: string[] = [];
    // Nos agendados, a hora de sair ocupa o lugar da caixa.
    const hasRoom = row.folder !== 'scheduled';
    if (hasRoom && this.mailboxId() === undefined && mailboxes.length > 1) {
      origins.push(mailboxes.find(({ id }) => id === row.mailboxId)?.name ?? '');
    }
    const view = this.shownView();
    if (view === 'all' || view === 'starred') origins.push(this.messages()[row.folder].title);
    return origins.filter((origin) => origin !== '');
  }

  /** Vale para a conversa aberta, para as selecionadas ou, na lista, para a linha com o foco. */
  private commands(): Command[] {
    const { commands, conversation, mailList } = this.messages();
    const group = commands.mail;
    const threadId = this.threadId();
    const rows = this.list.rows();
    const position = rows.findIndex((row) => row.threadId === threadId);
    const list = this.rows();
    const hasFocus = this.host.querySelector('shy-virtual-list')?.contains(document.activeElement);
    const focused = list && hasFocus ? rows[list.activeIndex()] : undefined;

    const change = (request: MessageChange) => {
      if (threadId === undefined && this.hasSelection()) {
        this.changeSelected(request);
        return;
      }
      const target = threadId ?? focused?.threadId;
      if (target === undefined) return;
      void this.actions.changeThread(target, this.shownView(), request);
      if (threadId === undefined) this.focusRows();
      else this.closeThread();
    };
    const targets = this.hasSelection() ? this.selected() : focused ? [focused] : [];
    const isRead = threadId === undefined && targets.some((row) => row.unreadCount > 0);
    const changes =
      threadId === undefined && targets.length === 0
        ? []
        : listChanges(this.shownView(), isRead, this.messages()).map((action) => ({
            id: action.icon,
            label: action.label,
            icon: action.icon,
            group,
            key: 'folder' in action.change ? FOLDER_KEYS[action.change.folder] : READ_KEY,
            run: () => {
              change(action.change);
            },
          }));

    const step = (id: string, label: string, key: string, row: MessageRow | undefined) => ({
      ...{ id, label, key, group, disabled: row === undefined },
      run: () => {
        if (row) this.openThread(row);
      },
    });
    const steps =
      threadId === undefined
        ? []
        : [
            step('next', commands.next, 'j', rows[position + 1]),
            step('previous', commands.previous, 'k', rows[position - 1]),
            {
              ...{ id: 'close', label: conversation.close, key: 'Escape', group, icon: 'x-lg' },
              run: () => {
                this.closeThread();
              },
            },
          ];
    return [
      ...changes,
      ...steps,
      {
        ...{ id: 'search', label: commands.search, key: '/', group, icon: 'search' },
        run: () => {
          this.focusSearch();
        },
      },
      {
        ...{ id: 'refresh', label: mailList.refresh, group, icon: 'arrow-clockwise' },
        run: () => void this.refresh(),
      },
    ];
  }

  private focusSearch(): void {
    // No celular, a conversa cobre o campo.
    if (this.isCompact() && this.threadId() !== undefined) this.showThread(null, true);
    afterNextRender(
      () => {
        this.field().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected search(event: Event): void {
    event.preventDefault();
    this.searchText.set(this.field().nativeElement.value.trim());
  }

  protected clearSearch(): void {
    this.resetSearch();
    this.field().nativeElement.focus();
  }

  private resetSearch(): void {
    this.field().nativeElement.value = '';
    this.searchText.set('');
    this.searchesEverywhere.set(false);
  }

  protected toggleLoaded(isSelected: boolean): void {
    if (isSelected) this.list.selectLoaded();
    else this.list.clearSelection();
  }

  protected openThread(row: MessageRow): void {
    // Com uma já aberta, "voltar" leva à lista, e não a cada conversa lida.
    this.showThread(row.threadId, this.threadId() !== undefined);
  }

  protected closeThread(): void {
    this.showThread(null, true);
    this.focusRows();
  }

  protected saveWidth(width: number): void {
    localStorage.setItem(WIDTH_KEY, width.toString());
  }

  protected toggle({ item, event }: ShyVirtualListEvent<MessageRow>): void {
    this.list.toggle(item, 'shiftKey' in event && event.shiftKey === true);
  }

  protected clearSelection(): void {
    this.list.clearSelection();
    this.focusRows();
  }

  protected changeSelected(change: MessageChange): void {
    void this.actions.changeSelected(change);
    this.focusRows();
  }

  protected toggleStar(row: MessageRow): void {
    void this.actions.toggleStar(row);
  }

  protected async refresh(): Promise<void> {
    void this.mailboxes.refresh();
    if (!(await this.list.refresh()) && this.list.state() === 'ready') {
      this.snackbar.show(this.messages().mailList.refreshFailed, { intent: 'danger' });
    }
  }

  private showThread(thread: ThreadId | null, replaceUrl: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { thread },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  /** O botão usado some com a seleção: sem isto, quem usa o teclado voltaria ao início da página. */
  private focusRows(): void {
    afterNextRender(
      () => {
        const rows = this.rows();
        if (rows !== undefined && this.list.rows().length > 0) rows.focusIndex(rows.activeIndex());
        else this.heading().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
