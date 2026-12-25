import { HttpErrorResponse } from '@angular/common/http';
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
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  MailView,
  Message,
  MessageChange,
  MessageId,
  Thread,
  ThreadId,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  EmptyStateComponent,
  IconButtonComponent,
  IconComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { Commands, type Command } from '../commands/commands';
import { Compact } from '../compact';
import { canReplyAll } from '../compose/answer';
import { Composer } from '../compose/composer';
import { I18n } from '../i18n/i18n';
import { Live } from '../live/live';
import { ActionBar } from '../mail/action-bar';
import { listChanges } from '../mail/list-changes';
import { MailActions } from '../mail/mail-actions';
import { Mailboxes } from '../mail/mailboxes';
import { ConversationApi } from './conversation-api';
import { MessageView } from './message-view';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** A conversa aberta, da mensagem mais antiga à mais recente. */
@Component({
  selector: 'app-conversation',
  imports: [
    ActionBar,
    AlertComponent,
    ButtonComponent,
    EmptyStateComponent,
    IconButtonComponent,
    IconComponent,
    MessageView,
    SkeletonComponent,
  ],
  templateUrl: './conversation.html',
  styleUrl: './conversation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'region',
    tabindex: '-1',
    '[attr.aria-label]': 'messages().conversation.label',
  },
})
export class Conversation {
  private readonly actions = inject(MailActions);
  private readonly api = inject(ConversationApi);
  private readonly mailboxes = inject(Mailboxes);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly attempt = signal(0);
  private readonly thread = signal<Thread | undefined>(undefined);

  readonly threadId = input.required<ThreadId>();
  /** A lista de onde a conversa foi aberta. */
  readonly view = input.required<MailView>();
  readonly closed = output();

  protected readonly composer = inject(Composer);
  protected readonly messages = inject(I18n).messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly state = signal<State>('loading');
  /** Não muda depois: marcar como lida não fecha o que a pessoa está lendo. */
  protected readonly startsOpen = signal<ReadonlySet<MessageId>>(new Set());

  protected readonly items = computed(() => this.thread()?.messages ?? []);
  protected readonly isTruncated = computed(() => this.thread()?.isTruncated ?? false);
  protected readonly subject = computed(() => {
    const subject = this.items()[0]?.subject ?? '';
    return subject === '' ? this.messages().mailList.noSubject : subject;
  });
  /** Abrir já marca como lida, então só sobra o contrário. */
  protected readonly changes = computed(() => listChanges(this.view(), false, this.messages()));

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const reading = this.api.thread(this.threadId()).subscribe({
        next: (thread) => {
          this.show(thread);
        },
        error: (cause: unknown) => {
          const isMissing = cause instanceof HttpErrorResponse && cause.status === 404;
          this.state.set(isMissing ? 'missing' : 'failed');
        },
      });
      untracked(() => {
        this.state.set('loading');
        this.thread.set(undefined);
        // No celular, a lista some: sem isto, o foco voltaria ao início da página.
        afterNextRender(
          () => {
            this.host.focus({ preventScroll: true });
          },
          { injector: this.injector },
        );
      });
      onCleanup(() => {
        reading.unsubscribe();
      });
    });
    inject(Commands).register(() => this.commands());
    const { changes } = inject(Live);
    effect(() => {
      if (changes() > 0) untracked(() => void this.sync());
    });
  }

  /** Respondem à mensagem mais recente. */
  private commands(): Command[] {
    const message = this.items().at(-1);
    if (message === undefined) return [];
    const { answers, commands } = this.messages();
    const answer = (kind: 'reply' | 'replyAll' | 'forward', key: string, icon: string) => ({
      ...{ id: icon, label: answers[kind], group: commands.mail, icon, key },
      run: () => void this.composer.answer(kind, message),
    });
    return [
      answer('reply', 'r', 'reply'),
      ...(this.canReplyAll(message) ? [answer('replyAll', 'a', 'reply-all')] : []),
      ...(message.isUnreadable ? [] : [answer('forward', 'f', 'forward')]),
    ];
  }

  protected canReplyAll(message: Message): boolean {
    return canReplyAll(message, this.mailboxes.addresses());
  }

  /** O que chega com a conversa aberta aparece fechado, para não ser dado como lido sem querer. */
  private async sync(): Promise<void> {
    const before = this.thread();
    if (before === undefined) return;
    try {
      const thread = await firstValueFrom(this.api.thread(this.threadId()));
      // Trocou de conversa, ou mudou algo nela, durante a leitura.
      if (this.thread() === before) this.thread.set(thread);
    } catch {
      // Continua como estava. O próximo aviso tenta de novo.
    }
  }

  protected markRead({ id, isRead }: Message): void {
    if (isRead) return;
    this.thread.update(
      (thread) =>
        thread && {
          ...thread,
          messages: thread.messages.map((message) =>
            message.id === id ? { ...message, isRead: true } : message,
          ),
        },
    );
    void this.actions.markOpened(this.threadId(), [id]);
  }

  protected async sendNow({ id }: Message): Promise<void> {
    await this.composer.sendNow(id);
    await this.sync();
  }

  /** A mensagem volta a ser rascunho. Se era a única, não sobra conversa para mostrar. */
  protected async edit({ id, outgoing }: Message): Promise<void> {
    if (!outgoing?.draftId || !(await this.composer.reopen(id, outgoing.draftId))) return;
    if (this.items().length === 1) this.closed.emit();
    else await this.sync();
  }

  protected retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected change(change: MessageChange): void {
    void this.actions.changeThread(this.threadId(), this.view(), change);
    this.closed.emit();
  }

  protected setTrusted({ from }: Message, isSenderTrusted: boolean): void {
    this.thread.update(
      (thread) =>
        thread && {
          ...thread,
          messages: thread.messages.map((message) =>
            message.from.address === from.address && message.authentication.dmarc === 'pass'
              ? { ...message, isSenderTrusted }
              : message,
          ),
        },
    );
  }

  private show(thread: Thread): void {
    const unread = thread.messages.filter(({ isRead }) => !isRead).map(({ id }) => id);
    const last = thread.messages.at(-1);
    const open = new Set(last ? [...unread, last.id] : unread);
    this.startsOpen.set(open);
    this.thread.set({
      ...thread,
      messages: thread.messages.map((message) => ({ ...message, isRead: true })),
    });
    this.state.set('ready');
    void this.actions.markOpened(this.threadId(), unread);
    const first = thread.messages.findIndex(({ id }) => open.has(id));
    afterNextRender(
      () => {
        if (this.host.ownerDocument.activeElement === this.host) {
          this.heading()?.nativeElement.focus({ preventScroll: true });
        }
        // Com muitas já lidas, começa na primeira que interessa.
        if (first > 3) {
          this.host.querySelectorAll('app-message-view')[first]?.scrollIntoView({ block: 'start' });
        }
      },
      { injector: this.injector },
    );
  }
}
