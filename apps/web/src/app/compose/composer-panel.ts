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
import {
  AlertComponent,
  ButtonComponent,
  ChipInputComponent,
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
import { parseChips, toChip, toRecipient, type RecipientKind } from './recipients';
import { QuotedMessage } from './quoted-message';
import { RichText } from './rich-text';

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
  ],
  templateUrl: './composer-panel.html',
  styleUrl: './composer-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'dialog',
    'aria-labelledby': 'composer-heading',
    '[attr.aria-modal]': 'composer.coversPage() ? "true" : null',
    '[class.covering]': 'composer.coversPage()',
    '(keydown.escape)': 'escape($any($event))',
    '(keydown.control.enter)': 'sendByKey($event)',
    '(keydown.meta.enter)': 'sendByKey($event)',
  },
})
export class ComposerPanel {
  private readonly mailboxes = inject(Mailboxes);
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
  protected readonly heading = computed(() => {
    const { compose, answers } = this.messages();
    const kind = this.composer.content()?.source?.kind;
    return kind === undefined ? compose.title : answers.title[kind];
  });
  protected readonly showsQuote = signal(false);
  protected readonly files = computed(() =>
    this.composer.keptAttachments().map(({ position, fileName, size }) => ({
      position,
      name: fileName || this.messages().attachments.unnamed(position + 1),
      size: formatSize(size, this.i18n.locale()),
    })),
  );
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
  protected removeQuote(): void {
    this.composer.updateSource({ hasQuote: false });
    this.editor().focus();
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

  /** Um endereço ainda sem vírgula só entra quando o campo perde o foco. */
  private finishTyping(): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement)) return;
    field.blur();
    field.focus();
  }
}
