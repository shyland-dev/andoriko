import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SHARED_FILE_DAYS, type DraftAttachmentId } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  ChipInputComponent,
  DialogService,
  FormFieldComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
  SelectComponent,
  type ShyChip,
} from '@shyland-dev/ui';

import { Compact } from '../compact';
import { I18n } from '../i18n/i18n';
import { formatSize } from '../mail/format-size';
import { Mailboxes } from '../mail/mailboxes';
import { Composer } from './composer';
import { Correspondents } from './correspondents';
import { parseChips, toChip, toRecipient, type RecipientKind } from './recipients';
import { QuotedMessage } from './quoted-message';
import { RichText } from './rich-text';
import { SignatureView } from './signature-view';

const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes('Files') ?? false;

const KINDS = ['to', 'cc', 'bcc'] as const;

/** Tela de escrever: painel sobre a lista no desktop e tela inteira no celular. */
@Component({
  selector: 'app-composer-panel',
  imports: [
    AlertComponent,
    ButtonComponent,
    ChipInputComponent,
    FormFieldComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    QuotedMessage,
    RichText,
    SelectComponent,
    SignatureView,
  ],
  templateUrl: './composer-panel.html',
  styleUrl: './composer-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'dialog',
    'aria-labelledby': 'composer-heading',
    '[attr.aria-modal]': 'composer.coversPage() ? "true" : null',
    '[class.covering]': 'composer.coversPage()',
    '[class.receiving]': 'isReceiving()',
    '(dragover)': 'dragOver($event)',
    '(dragleave)': 'dragLeave($event)',
    '(drop)': 'drop($event)',
    '(document:dragover)': 'keepPage($event)',
    '(document:drop)': 'keepPage($event)',
    '(keydown.escape)': 'escape($any($event))',
    '(keydown.control.enter)': 'sendByKey($event)',
    '(keydown.meta.enter)': 'sendByKey($event)',
  },
})
export class ComposerPanel {
  private readonly mailboxes = inject(Mailboxes);
  private readonly correspondents = inject(Correspondents);
  private readonly dialog = inject(DialogService);
  private readonly injector = inject(Injector);
  private readonly editor = viewChild.required(RichText);
  private readonly to = viewChild.required<ChipInputComponent>('to');

  protected readonly composer = inject(Composer);
  protected readonly isCompact = inject(Compact).isCompact;
  private readonly i18n = inject(I18n);
  protected readonly messages = this.i18n.messages;
  protected readonly initialBody = this.composer.content()?.body ?? [];
  protected readonly parse = (text: string) =>
    parseChips(text, this.messages().compose.invalidAddress);
  protected readonly removeLabel = ({ label, value }: ShyChip) =>
    this.messages().compose.removeRecipient(label ?? value);
  protected readonly addedText = (chips: readonly ShyChip[]) =>
    this.messages().compose.recipientsAdded(chips.map(({ label, value }) => label ?? value));
  protected readonly removedText = ({ label, value }: ShyChip) =>
    this.messages().compose.recipientRemoved(label ?? value);

  private readonly opened = signal<ReadonlySet<RecipientKind>>(
    new Set(this.composer.content()?.recipients.map(({ kind }) => kind)),
  );
  protected readonly hasCopies = computed(
    () => this.opened().has('cc') || this.chips().cc.length > 0,
  );
  protected readonly hasHiddenCopies = computed(
    () => this.opened().has('bcc') || this.chips().bcc.length > 0,
  );
  protected readonly chips = computed(() => {
    const recipients = this.composer.content()?.recipients ?? [];
    const { invalidAddress } = this.messages().compose;
    const chipsOf = (kind: RecipientKind) =>
      recipients.filter((item) => item.kind === kind).map((item) => toChip(item, invalidAddress));
    return { to: chipsOf('to'), cc: chipsOf('cc'), bcc: chipsOf('bcc') };
  });
  /** O que está sendo digitado em um dos campos de destinatário. */
  protected readonly query = signal('');
  protected readonly suggestions = computed(() => {
    const recipients = this.composer.content()?.recipients ?? [];
    const taken = new Set(recipients.map(({ address }) => address.toLowerCase()));
    return this.correspondents.suggest(this.query(), taken);
  });
  protected readonly heading = computed(() => {
    const { compose, answers } = this.messages();
    const kind = this.composer.content()?.source?.kind;
    return kind === undefined ? compose.title : answers.title[kind];
  });
  protected readonly showsQuote = signal(false);
  protected readonly originalFiles = computed(() =>
    this.composer.keptAttachments().map(({ position, fileName, size }) => ({
      position,
      name: fileName || this.messages().attachments.unnamed(position + 1),
      size: formatSize(size, this.i18n.locale()),
    })),
  );
  /** As imagens do corpo só aparecem aqui enquanto sobem, ou se falharem. */
  protected readonly files = computed(() => {
    const locale = this.i18n.locale();
    const { unnamed, failed, asLink } = this.messages().compose.files;
    return [
      ...this.composer
        .attachments()
        .filter(({ isInline }) => !isInline)
        .map(({ id, fileName, size, isShared }) => ({
          id,
          name: fileName,
          detail: [formatSize(size, locale), ...(isShared ? [asLink(SHARED_FILE_DAYS)] : [])].join(
            ' · ',
          ),
          icon: isShared ? 'link-45deg' : 'paperclip',
          url: this.composer.attachmentUrl(id),
          hasFailed: false,
        })),
      ...this.composer.uploads().map(({ id, file, progress, hasFailed }) => ({
        id,
        name: file.name,
        detail: hasFailed
          ? failed
          : progress.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 0 }),
        icon: hasFailed ? 'exclamation-triangle' : 'paperclip',
        url: undefined,
        hasFailed,
      })),
    ].map((file) => ({ ...file, name: file.name || unnamed }));
  });
  /** Só o que muda de fato: ler cada porcentagem atrapalharia. */
  protected readonly fileStatus = computed(() => {
    const uploads = this.composer.uploads();
    const { uploading, attached } = this.messages().compose.files;
    if (uploads.some(({ hasFailed }) => !hasFailed)) return uploading;
    const count = this.composer.attachments().length;
    return this.hasAttached() && uploads.length === 0 && count > 0 ? attached(count) : '';
  });
  private readonly hasAttached = signal(false);
  protected readonly isReceiving = signal(false);
  protected readonly addImage = (file: File) => {
    this.hasAttached.set(true);
    return this.composer.attach([file], true)[0];
  };
  protected readonly imageUrl = (id: DraftAttachmentId) => this.composer.attachmentUrl(id);
  protected readonly senders = computed(() => {
    const addresses = (this.mailboxes.all() ?? []).flatMap((mailbox) => mailbox.addresses);
    // Um endereço que a pessoa deixou de acessar aparece, para ela ver por que não envia.
    const from = this.composer.content()?.from ?? '';
    const all = from === '' || addresses.includes(from) ? addresses : [from, ...addresses];
    return all.map((address) => ({ value: address, label: address }));
  });
  protected readonly status = computed(() => {
    const { compose } = this.messages();
    const status = this.composer.status();
    return status === 'idle' ? '' : compose[status];
  });

  constructor() {
    void this.correspondents.refresh();
    if (this.mailboxes.all() === undefined) void this.mailboxes.refresh();
    effect(() => {
      const [first] = this.senders();
      if (first && this.composer.content()?.from === '') {
        untracked(() => {
          this.composer.setDefaultFrom(this.preferredSender() ?? first.value);
        });
      }
    });
    afterNextRender(() => {
      if (this.chips().to.length === 0) this.to().focus();
      else this.editor().focus();
    });
  }

  /** Quem está em uma caixa escreve por ela. */
  private preferredSender(): string | undefined {
    const id = new URLSearchParams(location.search).get('mailbox');
    return this.mailboxes.all()?.find((mailbox) => mailbox.id === id)?.addresses[0];
  }

  protected setChips(kind: RecipientKind, chips: readonly ShyChip[]): void {
    const current = this.chips();
    this.composer.update({
      recipients: KINDS.flatMap((item) =>
        (item === kind ? chips : current[item]).map((chip) => toRecipient(chip, item)),
      ),
    });
  }

  protected showField(kind: RecipientKind): void {
    this.opened.update((kinds) => new Set(kinds).add(kind));
    // O botão some: o foco segue para o campo que ele abriu.
    afterNextRender(() => document.querySelector<HTMLElement>(`#composer-${kind}`)?.focus(), {
      injector: this.injector,
    });
  }

  protected setSender(value: unknown): void {
    if (typeof value === 'string') this.composer.update({ from: value });
  }

  protected setSubject(event: Event): void {
    this.composer.update({ subject: (event.target as HTMLInputElement).value });
  }

  /** O botão que foi usado some: o foco segue para o texto. */
  protected setSignature(hasSignature: boolean): void {
    this.composer.update({ hasSignature });
    this.editor().focus();
  }

  /** O botão que foi usado some: o foco segue para o texto. */
  protected removeQuote(): void {
    this.composer.updateSource({ hasQuote: false });
    this.editor().focus();
  }

  protected pickFiles(event: Event): void {
    const field = event.target as HTMLInputElement;
    const files = [...(field.files ?? [])];
    // Para escolher o mesmo arquivo de novo valer.
    field.value = '';
    this.attach(files);
  }

  protected attach(files: File[]): void {
    if (files.length === 0) return;
    this.hasAttached.set(true);
    this.composer.attach(files);
  }

  protected removeUpload(id: DraftAttachmentId): void {
    this.editor().removeImage(id);
    void this.composer.removeAttachment(id);
    this.editor().focus();
  }

  protected dragOver(event: DragEvent): void {
    if (hasFiles(event) && !this.composer.isSending()) this.isReceiving.set(true);
  }

  protected dragLeave({ relatedTarget, currentTarget }: DragEvent): void {
    const isInside = (currentTarget as Element).contains(relatedTarget as Element | null);
    if (!isInside) this.isReceiving.set(false);
  }

  protected drop(event: DragEvent): void {
    this.isReceiving.set(false);
    // O editor já recebeu o que foi solto no texto.
    if (event.defaultPrevented || !hasFiles(event) || this.composer.isSending()) return;
    event.preventDefault();
    this.attach([...(event.dataTransfer?.files ?? [])]);
  }

  /** Soltar um arquivo fora do painel abriria o arquivo no lugar da mensagem. */
  protected keepPage(event: DragEvent): void {
    if (hasFiles(event)) event.preventDefault();
  }

  protected removeFile(position: number): void {
    const attachments = this.composer.content()?.source?.attachments ?? [];
    this.composer.updateSource({ attachments: attachments.filter((item) => item !== position) });
    this.editor().focus();
  }

  protected escape(event: KeyboardEvent): void {
    // Uma lista ou um campo do painel já usou a tecla.
    if (event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    this.finishTyping();
    void this.composer.close();
  }

  protected sendByKey(event: Event): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    this.finishTyping();
    void this.composer.send();
  }

  /** O que falta para enviar aparece antes de a pessoa escolher a hora. */
  protected async schedule(): Promise<void> {
    if (!this.composer.canSend()) return;
    const { ScheduleDialog } = await import('./schedule-dialog');
    const sendAt = await this.dialog.open<unknown, unknown, Date>(ScheduleDialog).closed;
    if (sendAt !== undefined) await this.composer.send(sendAt);
  }

  /** Um endereço ainda sem vírgula só entra quando o campo perde o foco. */
  private finishTyping(): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement)) return;
    field.blur();
    field.focus();
  }
}
