import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  blockedSenderSchema,
  type Attachment,
  type Delivery,
  type Message,
  type MessageBody,
} from '@andoriko/contracts';
import {
  AlertComponent,
  AvatarComponent,
  BadgeComponent,
  ButtonComponent,
  IconButtonComponent,
  IconComponent,
  SkeletonComponent,
  SnackbarService,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { I18n } from '../i18n/i18n';
import type { AnswerKind } from '../compose/answer';
import { Compact } from '../compact';
import { describeDate, describeMoment } from '../mail/describe-date';
import { FiltersApi } from '../mail/filters-api';
import { formatSize } from '../mail/format-size';
import { cleanMessage, type ImageSource } from '../mail/message-html';
import { splitLinks, splitQuote } from '../mail/message-text';
import { pictureUrl } from '../pictures/picture-url';
import { ConversationApi } from './conversation-api';
import { MessageFrame } from './message-frame';
import { loadImages } from './message-images';

/** As que o Worker entrega como imagem. As demais só dá para baixar. */
const PREVIEWS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

type Person = Message['from'];
type BodyState = 'closed' | 'loading' | 'failed' | MessageBody;

function formatPerson({ name, address }: Person): string {
  return name === '' || name === address ? address : `${name} <${address}>`;
}

/** Uma mensagem da conversa. O corpo só é lido quando ela abre. */
@Component({
  selector: 'app-message-view',
  imports: [
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    ButtonComponent,
    IconButtonComponent,
    IconComponent,
    MessageFrame,
    SkeletonComponent,
  ],
  templateUrl: './message-view.html',
  styleUrl: './message-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageView {
  private readonly api = inject(ConversationApi);
  private readonly i18n = inject(I18n);
  private readonly snackbar = inject(SnackbarService);
  private readonly closing = new AbortController();

  readonly message = input.required<Message>();
  readonly startsOpen = input(false, { transform: booleanAttribute });
  /** Vale para as outras mensagens da mesma pessoa. */
  private readonly filters = inject(FiltersApi);
  readonly trustChanged = output<boolean>();
  readonly opened = output();
  /** Mostra "Responder a todos". */
  readonly hasOthers = input(false);
  readonly answered = output<AnswerKind>();
  /** Enviar o que está agendado ou não saiu. */
  readonly sendRequested = output();
  /** Cancelar o envio e voltar ao rascunho. */
  readonly editRequested = output();

  protected readonly messages = this.i18n.messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly isOpen = linkedSignal(() => this.startsOpen());
  protected readonly showsDetails = signal(false);
  protected readonly showsQuote = signal(false);
  protected readonly state = signal<BodyState>('closed');
  protected readonly loadedImages = signal<ReadonlyMap<number, string>>(new Map());
  protected readonly failedImages = signal(0);
  protected readonly remoteState = signal<'blocked' | 'loading' | 'done'>('blocked');
  private readonly brokenPreviews = signal<ReadonlySet<number>>(new Set());

  protected readonly sender = computed(() => {
    const { name, address } = this.message().from;
    return name || address || this.messages().mailList.noSender;
  });
  protected readonly picture = computed(() => pictureUrl(this.message().senderPicture));
  protected readonly address = computed(() => {
    const { name, address } = this.message().from;
    return name === '' || name === address ? '' : address;
  });
  protected readonly received = computed(() =>
    describeDate(this.message().receivedAt, this.i18n.locale()),
  );
  protected readonly recipients = computed(() => {
    const people = this.message().recipients.filter(({ kind }) => kind !== 'reply_to');
    const texts = this.messages().message;
    const nameOf = ({ kind, name, address }: (typeof people)[number]) =>
      kind === 'bcc' ? `${name || address} (${texts.bcc})` : name || address;
    return people.length === 0 ? texts.noRecipients : texts.to(people.map(nameOf).join(', '));
  });
  /** Vazio na recebida e na que saiu sem problema. */
  protected readonly sending = computed(() => {
    const { outgoing, recipients, folder } = this.message();
    if (outgoing === null) return undefined;
    const { status, failure, sendAt } = outgoing;
    const texts = this.messages().sending;
    if (status === 'sent') {
      const lost = recipients.filter(({ delivery }) => delivery?.status === 'bounced');
      if (lost.length === 0) return undefined;
      const people = lost.map(({ address }) => address).join(', ');
      return { intent: 'danger', text: texts.bounced(people) } as const;
    }
    if (status === 'unknown') return { intent: 'warning', text: texts.unknown } as const;
    if (status === 'failed') {
      return { intent: 'danger', text: texts.failed[failure ?? 'unavailable'] } as const;
    }
    if (folder === 'scheduled') {
      const text = texts.scheduled(describeMoment(sendAt, this.i18n.locale()));
      return { intent: 'info', text } as const;
    }
    return failure === null
      ? ({ intent: undefined, text: texts.pending } as const)
      : ({ intent: 'warning', text: texts.retrying } as const);
  });
  /** Só para quem enviou. A que está em dúvida não volta ao rascunho: ela pode ter chegado. */
  protected readonly sendActions = computed(() => {
    const { outgoing, folder } = this.message();
    const texts = this.messages().sending;
    if (outgoing === null || outgoing.draftId === null) return undefined;
    if (folder === 'scheduled') return { send: texts.now, edit: texts.cancel };
    if (outgoing.status === 'failed') return { send: texts.again, edit: texts.edit };
    return outgoing.status === 'unknown' ? { send: texts.again, edit: undefined } : undefined;
  });
  /** Vazio fora do spam. Toda mensagem que está lá diz por quê. */
  protected readonly spam = computed(() => {
    const { folder, outgoing, spamReasons } = this.message();
    if (folder !== 'spam' || outgoing !== null) return undefined;
    const texts = this.messages().spamNotice;
    return {
      heading: spamReasons.length === 0 ? texts.manual : texts.automatic,
      reasons: spamReasons.map((reason) => texts.reasons[reason]),
    };
  });
  protected readonly details = computed(() => {
    const texts = this.messages().message;
    const { from, recipients, sentAt, receivedAt, size, authentication, outgoing } = this.message();
    const locale = this.i18n.locale();
    const { sending } = this.messages();
    const describeDelivery = (address: string, { status, detail }: Delivery) =>
      `${address}: ${sending.delivery[status]}${status === 'delivered' || !detail ? '' : ` (${detail})`}`;
    const list = (kind: string) =>
      recipients
        .filter((person) => person.kind === kind)
        .map(formatPerson)
        .join(', ');
    return [
      { label: texts.from, value: formatPerson(from) },
      { label: texts.toLabel, value: list('to') },
      { label: texts.cc, value: list('cc') },
      { label: texts.bcc, value: list('bcc') },
      ...recipients.flatMap(({ address, delivery }) =>
        delivery
          ? [{ label: sending.deliveryLabel, value: describeDelivery(address, delivery) }]
          : [],
      ),
      { label: texts.replyTo, value: list('reply_to') },
      { label: texts.sentAt, value: sentAt === null ? '' : describeDate(sentAt, locale).full },
      ...(outgoing
        ? []
        : [{ label: texts.receivedAt, value: describeDate(receivedAt, locale).full }]),
      { label: texts.size, value: formatSize(size, locale) },
      ...(outgoing
        ? []
        : [
            { label: 'SPF', value: texts.checks[authentication.spf] },
            { label: 'DKIM', value: texts.checks[authentication.dkim] },
            { label: 'DMARC', value: texts.checks[authentication.dmarc] },
          ]),
    ].filter(({ value }) => value !== '');
  });
  protected readonly answers = computed(() => {
    const { answers } = this.messages();
    return [
      { kind: 'reply', icon: 'reply', label: answers.reply, isShown: true },
      { kind: 'replyAll', icon: 'reply-all', label: answers.replyAll, isShown: this.hasOthers() },
      // Do que não foi lido, só o original serve, e ele pode ser baixado e anexado.
      {
        kind: 'forward',
        icon: 'forward',
        label: answers.forward,
        isShown: !this.message().isUnreadable,
      },
    ].filter(({ isShown }) => isShown) as { kind: AnswerKind; icon: string; label: string }[];
  });
  protected readonly canBlock = computed(
    () => blockedSenderSchema.safeParse(this.message().from.address).success,
  );
  protected readonly originalUrl = computed(() => this.api.originalUrl(this.message().id));

  protected readonly body = computed(() => {
    const state = this.state();
    return typeof state === 'string' ? undefined : state;
  });
  protected readonly html = computed(() => {
    const html = this.body()?.html;
    const clean = html ? cleanMessage(html) : undefined;
    return clean?.isEmpty ? undefined : clean;
  });
  protected readonly text = computed(() => {
    const { own, quote } = splitQuote(this.body()?.text ?? '');
    return { own: splitLinks(own), quote: splitLinks(quote) };
  });
  protected readonly hasQuote = computed(
    () => this.html()?.hasQuote ?? this.text().quote.length > 0,
  );
  protected readonly hasRemoteImages = computed(
    () => this.html()?.images.some(({ kind }) => kind === 'remote') ?? false,
  );
  /** Sem DMARC, qualquer um poderia se passar pelo remetente liberado. */
  protected readonly canTrust = computed(() => this.message().authentication.dmarc === 'pass');

  protected readonly attachments = computed(() => {
    const { id, attachments } = this.message();
    return attachments.map((file) => ({
      ...file,
      name: file.fileName || this.messages().attachments.unnamed(file.position + 1),
      sizeText: formatSize(file.size, this.i18n.locale()),
      url: this.api.attachmentUrl(id, file.position),
      hasPreview: this.hasPreview(file),
    }));
  });

  constructor() {
    effect(() => {
      if (this.isOpen() && this.state() === 'closed' && !this.message().isUnreadable) {
        untracked(() => void this.load());
      }
    });
    effect(() => {
      const { isSenderTrusted, folder } = this.message();
      // No spam, a pessoa decide a cada mensagem.
      if (isSenderTrusted && folder !== 'spam' && this.hasRemoteImages()) {
        untracked(() => void this.showRemoteImages());
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.closing.abort();
    });
  }

  protected toggle(): void {
    this.isOpen.update((isOpen) => !isOpen);
    if (this.isOpen()) this.opened.emit();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.state.set(await firstValueFrom(this.api.body(this.message().id)));
    } catch {
      this.state.set('failed');
      return;
    }
    await this.loadImages('attachment');
  }

  protected async showRemoteImages(): Promise<void> {
    if (this.remoteState() !== 'blocked') return;
    this.remoteState.set('loading');
    await this.loadImages('remote');
    this.remoteState.set('done');
  }

  protected async setTrusted(isTrusted: boolean): Promise<void> {
    try {
      await this.api.setTrusted(this.message().id, isTrusted);
      this.trustChanged.emit(isTrusted);
    } catch {
      this.snackbar.show(this.messages().images.trustFailed, { intent: 'danger' });
    }
  }

  /** Só vale para o que ainda vai chegar: esta mensagem fica onde está. */
  protected async block(): Promise<void> {
    const { mailboxId, from } = this.message();
    const texts = this.messages();
    try {
      await this.filters.setBlocked(mailboxId, from.address, true);
      const answer = await this.snackbar.undo(texts.blocking.done(from.address), {
        label: texts.mailDone.undo,
      });
      if (answer === 'undo') await this.filters.setBlocked(mailboxId, from.address, false);
    } catch {
      this.snackbar.show(texts.requestErrors.unknown, { intent: 'danger' });
    }
  }

  protected hidePreview(position: number): void {
    this.brokenPreviews.update((positions) => new Set(positions).add(position));
  }

  private hasPreview({ contentType, position }: Attachment): boolean {
    return PREVIEWS.includes(contentType) && !this.brokenPreviews().has(position);
  }

  private async loadImages(kind: ImageSource['kind']): Promise<void> {
    const failed = await loadImages(
      this.html()?.images ?? [],
      kind,
      (source) => this.readImage(source),
      (positions, url) => {
        this.loadedImages.update((images) => {
          const next = new Map(images);
          positions.forEach((position) => next.set(position, url));
          return next;
        });
      },
      this.closing.signal,
    );
    this.failedImages.update((total) => total + failed);
  }

  private async readImage(source: ImageSource): Promise<string> {
    const { id, attachments } = this.message();
    if (source.kind === 'remote') return this.api.remoteImage(id, source.url);
    const file = attachments.find(({ contentId }) => contentId === source.contentId);
    if (file === undefined) throw new Error('A imagem não veio na mensagem');
    return this.api.attachmentImage(id, file.position);
  }
}
