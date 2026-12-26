import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  type FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';
import {
  blockedSenderSchema,
  type Filter,
  type MailboxId,
  type MailboxRules,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  FormFieldComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
  ListComponent,
  ListItemComponent,
  SelectComponent,
  SkeletonComponent,
  SnackbarService,
} from '@shyland-dev/ui';

import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { FiltersApi } from '../../mail/filters-api';
import { MailActions } from '../../mail/mail-actions';
import { Mailboxes } from '../../mail/mailboxes';
import { describeFilter } from './describe-filter';
import { FilterForm, type SavedFilter } from './filter-form';

const NOTHING: MailboxRules = { filters: [], blockedSenders: [] };

/** O que cada caixa faz sozinha com o que chega: filtros e remetentes bloqueados. */
@Component({
  selector: 'app-filters',
  imports: [
    AlertComponent,
    ButtonComponent,
    FilterForm,
    FormFieldComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    ListComponent,
    ListItemComponent,
    ReactiveFormsModule,
    SelectComponent,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './filters.html',
  styleUrl: './filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Filters {
  private readonly api = inject(FiltersApi);
  private readonly actions = inject(MailActions);
  private readonly source = inject(Mailboxes);
  private readonly snackbar = inject(SnackbarService);
  private readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly chosen = signal<MailboxId | undefined>(undefined);

  protected readonly messages = this.i18n.messages;
  protected readonly changing = injectRequest();
  protected readonly blocking = injectRequest();
  protected readonly mailboxes = this.source.all;
  protected readonly mailbox = computed(() => {
    const all = this.mailboxes();
    return all?.find(({ id }) => id === this.chosen()) ?? all?.[0];
  });
  protected readonly options = computed(() =>
    (this.mailboxes() ?? []).map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly data = rxResource({
    params: () => this.mailbox()?.id,
    stream: ({ params }) => this.api.rules(params),
  });
  protected readonly rules = computed(() => (this.data.hasValue() ? this.data.value() : NOTHING));
  protected readonly filters = computed(() =>
    this.rules().filters.map((filter) => ({
      filter,
      ...describeFilter(filter, this.messages(), this.i18n.locale()),
    })),
  );
  /** O filtro aberto. `new` é um que ainda não existe. */
  protected readonly editing = signal<Filter | 'new' | undefined>(undefined);
  protected readonly edited = computed(() => {
    const editing = this.editing();
    return editing === 'new' ? undefined : editing;
  });
  protected readonly blockForm = inject(NonNullableFormBuilder).group({
    sender: ['', matchesSchema(blockedSenderSchema)],
  });

  constructor() {
    void this.source.refresh();
  }

  protected choose(value: unknown): void {
    this.editing.set(undefined);
    this.chosen.set(this.mailboxes()?.find(({ id }) => id === value)?.id);
  }

  protected async finish({ id, actions, isApplied }: SavedFilter): Promise<void> {
    this.editing.set(undefined);
    this.data.reload();
    if (isApplied) await this.actions.applyFilter(id, actions);
    else this.snackbar.show(this.messages().filters.saved, { intent: 'success' });
  }

  protected async remove(mailboxId: MailboxId, { id, conditions, actions }: Filter): Promise<void> {
    const { ok } = await this.changing.run(() => this.api.remove(mailboxId, id));
    if (!ok) return;
    this.data.reload();
    if (!(await this.wantsBack(this.messages().filters.removed))) return;
    await this.changing.run(() => this.api.create(mailboxId, { conditions, actions }));
    this.data.reload();
  }

  protected async block(mailboxId: MailboxId, form: FormGroupDirective): Promise<void> {
    if (this.blocking.sending() || !readyToSend(this.blockForm, this.host)) return;
    const sender = blockedSenderSchema.parse(this.blockForm.getRawValue().sender);
    const { ok } = await this.blocking.run(() => this.api.setBlocked(mailboxId, sender, true));
    if (!ok) return;
    this.data.reload();
    // Só `reset` deixaria o formulário como enviado, e o campo vazio apareceria com erro.
    form.resetForm();
    this.snackbar.show(this.messages().blocking.done(sender), { intent: 'success' });
  }

  protected async unblock(mailboxId: MailboxId, sender: string): Promise<void> {
    const { ok } = await this.blocking.run(() => this.api.setBlocked(mailboxId, sender, false));
    if (!ok) return;
    this.data.reload();
    if (!(await this.wantsBack(this.messages().blocking.undone(sender)))) return;
    await this.blocking.run(() => this.api.setBlocked(mailboxId, sender, true));
    this.data.reload();
  }

  private async wantsBack(text: string): Promise<boolean> {
    const { undo } = this.messages().mailDone;
    return (await this.snackbar.undo(text, { label: undo })) === 'undo';
  }
}
