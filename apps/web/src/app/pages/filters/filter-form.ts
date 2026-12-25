import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  filterActionsSchema,
  filterConditionsSchema,
  filterTermSchema,
  type Filter,
  type FilterActions,
  type FilterId,
  type FilterPreview,
  type FilterRequest,
  type MailboxId,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  CheckboxComponent,
  ChipInputComponent,
  FormFieldComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SelectComponent,
  type ShyChip,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { describeDate } from '../../mail/describe-date';
import { FiltersApi } from '../../mail/filters-api';
import { TERM_FIELDS, type TermField } from './describe-filter';

export interface SavedFilter {
  id: FilterId;
  actions: FilterActions;
  /** A pessoa pediu para mudar também o que já chegou. */
  isApplied: boolean;
}

/** Cria ou edita um filtro. Só salva depois de mostrar o que ele pega hoje. */
@Component({
  selector: 'app-filter-form',
  imports: [
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    ChipInputComponent,
    FormFieldComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SelectComponent,
  ],
  templateUrl: './filter-form.html',
  styleUrl: './filter-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterForm {
  private readonly api = inject(FiltersApi);
  private readonly i18n = inject(I18n);

  readonly mailboxId = input.required<MailboxId>();
  /** Sem ele, cria um. */
  readonly filter = input<Filter>();
  readonly saved = output<SavedFilter>();
  readonly cancelled = output();

  protected readonly messages = this.i18n.messages;
  protected readonly fields = TERM_FIELDS;
  protected readonly previewing = injectRequest();
  protected readonly saving = injectRequest();
  protected readonly chips = linkedSignal<Record<TermField, readonly ShyChip[]>>(() => {
    const conditions = this.filter()?.conditions;
    const chipsOf = (field: TermField) => (conditions?.[field] ?? []).map((value) => ({ value }));
    return {
      from: chipsOf('from'),
      to: chipsOf('to'),
      subject: chipsOf('subject'),
      words: chipsOf('words'),
    };
  });
  protected readonly hasAttachment = linkedSignal(
    () => this.filter()?.conditions.hasAttachment ?? false,
  );
  protected readonly actions = linkedSignal<FilterActions>(
    () => this.filter()?.actions ?? { folder: null, isRead: false, isStarred: false },
  );
  protected readonly appliesNow = signal(false);
  /** Diz o que falta, depois da primeira tentativa. */
  protected readonly wasTried = signal(false);
  private readonly preview = signal<{ of: FilterRequest; result: FilterPreview } | undefined>(
    undefined,
  );

  protected readonly folders = computed(() => {
    const { keep, folders } = this.messages().filters;
    return [
      { value: '', label: keep },
      { value: 'archive', label: folders.archive },
      { value: 'trash', label: folders.trash },
    ];
  });
  private readonly request = computed<FilterRequest>(() => {
    const chips = this.chips();
    const termsOf = (field: TermField) => chips[field].map(({ value }) => value);
    return {
      conditions: {
        from: termsOf('from'),
        to: termsOf('to'),
        subject: termsOf('subject'),
        words: termsOf('words'),
        hasAttachment: this.hasAttachment(),
      },
      actions: this.actions(),
    };
  });
  protected readonly problem = computed(() => {
    const { conditions, actions } = this.request();
    const texts = this.messages().filters;
    if (!filterConditionsSchema.safeParse(conditions).success) return texts.noConditions;
    return filterActionsSchema.safeParse(actions).success ? undefined : texts.noActions;
  });
  /** Some assim que algo muda: a prévia é sempre do que está na tela. */
  protected readonly seen = computed(() => {
    const preview = this.preview();
    if (preview?.of !== this.request()) return undefined;
    const { result } = preview;
    const texts = this.messages();
    return {
      ...result,
      examples: result.examples.map((example) => ({
        ...example,
        sender: example.sender || texts.mailList.noSender,
        subject: example.subject || texts.mailList.noSubject,
        date: describeDate(example.receivedAt, this.i18n.locale()),
      })),
    };
  });

  protected readonly parse = (text: string): ShyChip[] =>
    text
      .split(/[,;\t\r\n]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((value) => ({
        value,
        ...(!filterTermSchema.safeParse(value).success && {
          error: this.messages().filters.invalidTerm,
        }),
      }));
  protected readonly removeLabel = ({ value }: ShyChip) =>
    this.messages().compose.removeRecipient(value);
  protected readonly addedText = (chips: readonly ShyChip[]) =>
    this.messages().compose.recipientsAdded(chips.map(({ value }) => value));
  protected readonly removedText = ({ value }: ShyChip) =>
    this.messages().compose.recipientRemoved(value);

  protected setChips(field: TermField, chips: readonly ShyChip[]): void {
    this.chips.update((current) => ({ ...current, [field]: chips }));
  }

  protected setFolder(value: unknown): void {
    const folder = value === 'archive' || value === 'trash' ? value : null;
    this.actions.update((actions) => ({ ...actions, folder }));
  }

  protected setAction(name: 'isRead' | 'isStarred', value: boolean): void {
    this.actions.update((actions) => ({ ...actions, [name]: value }));
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.wasTried.set(true);
    if (this.problem() !== undefined || this.previewing.sending() || this.saving.sending()) return;
    if (this.seen() === undefined) await this.show();
    else await this.save();
  }

  private async show(): Promise<void> {
    const request = this.request();
    this.appliesNow.set(false);
    const result = await this.previewing.run(() => this.api.preview(this.mailboxId(), request));
    if (result.ok) this.preview.set({ of: request, result: result.value });
  }

  private async save(): Promise<void> {
    const request = this.request();
    const mailboxId = this.mailboxId();
    const current = this.filter()?.id;
    const result = await this.saving.run(async () => {
      if (current === undefined) return this.api.create(mailboxId, request);
      await this.api.update(mailboxId, current, request);
      return current;
    });
    if (!result.ok) return;
    this.saved.emit({ id: result.value, actions: request.actions, isApplied: this.appliesNow() });
  }
}
