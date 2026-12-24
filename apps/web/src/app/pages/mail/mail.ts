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
import {
  mailboxIdSchema,
  MAX_SEARCH_LENGTH,
  type Folder,
  type MailView,
  type MessageChange,
  type MessageRow,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  CheckboxComponent,
  EmptyStateComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
  MenuComponent,
  MenuDirective,
  MenuItemComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SkeletonComponent,
  SnackbarService,
  SpinnerComponent,
  VirtualItemDirective,
  VirtualListComponent,
  type ShyVirtualListEvent,
} from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import type { Messages } from '../../i18n/pt-br';
import { FOLDER_ICONS, MOVES } from '../../mail/folders';
import { MailActions } from '../../mail/mail-actions';
import { MailList } from '../../mail/mail-list';
import { Mailboxes } from '../../mail/mailboxes';
import { MessageLine } from '../../mail/message-line';

interface SelectionAction {
  label: string;
  icon: string;
  change: MessageChange;
}

/** No celular, as demais ficam no menu "⋯". */
const VISIBLE_ON_PHONE = 3;

function describeMove(view: MailView, folder: Folder, messages: Messages): string {
  const texts = messages.mailActions;
  if (folder === 'inbox' && view === 'spam') return texts.notSpam;
  if (folder === 'inbox' && view === 'trash') return texts.restore;
  return texts[folder];
}

/** Lista de conversas de uma pasta, de uma caixa ou de todas. */
@Component({
  selector: 'app-mail',
  imports: [
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    EmptyStateComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    MenuComponent,
    MenuDirective,
    MenuItemComponent,
    MessageLine,
    SegmentedComponent,
    SegmentedItemComponent,
    SkeletonComponent,
    SpinnerComponent,
    VirtualItemDirective,
    VirtualListComponent,
  ],
  templateUrl: './mail.html',
  styleUrl: './mail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mail {
  private readonly actions = inject(MailActions);
  private readonly injector = inject(Injector);
  private readonly mailboxes = inject(Mailboxes);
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

  protected readonly list = inject(MailList);
  protected readonly messages = inject(I18n).messages;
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

  protected readonly selectionActions = computed<SelectionAction[]>(() => {
    const messages = this.messages();
    const isRead = this.selected().some((row) => row.unreadCount > 0);
    const [first, ...others] = MOVES[this.shownView()].map((folder) => ({
      label: describeMove(this.shownView(), folder, messages),
      icon: FOLDER_ICONS[folder],
      change: { folder },
    }));
    const read = {
      label: isRead ? messages.mailActions.read : messages.mailActions.unread,
      icon: isRead ? 'envelope-open' : 'envelope',
      change: { isRead },
    };
    const [second, ...rest] = others;
    return [first, second, read, ...rest].filter((action) => action !== undefined);
  });
  protected readonly phoneMenu = computed(() => this.selectionActions().slice(VISIBLE_ON_PHONE));
  protected readonly visibleOnPhone = VISIBLE_ON_PHONE;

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
  }

  /** Mostra a caixa ou a pasta só quando a lista mistura mais de uma. */
  protected originsOf(row: MessageRow): string[] {
    const mailboxes = this.mailboxes.all() ?? [];
    const origins: string[] = [];
    if (this.mailboxId() === undefined && mailboxes.length > 1) {
      origins.push(mailboxes.find(({ id }) => id === row.mailboxId)?.name ?? '');
    }
    const view = this.shownView();
    if (view === 'all' || view === 'starred') origins.push(this.messages()[row.folder].title);
    return origins.filter((origin) => origin !== '');
  }

  protected search(event: Event): void {
    event.preventDefault();
    this.searchText.set(this.field().nativeElement.value.trim());
  }

  protected clearSearch(): void {
    const field = this.field().nativeElement;
    field.value = '';
    this.searchText.set('');
    this.searchesEverywhere.set(false);
    field.focus();
  }

  protected toggleLoaded(isSelected: boolean): void {
    if (isSelected) this.list.selectLoaded();
    else this.list.clearSelection();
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
