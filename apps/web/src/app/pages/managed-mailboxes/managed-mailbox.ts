import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  type FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  mailboxAddressSchema,
  mailboxNameRequestSchema,
  type AddressRoute,
  type ManagedMailbox,
  type User,
} from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  DialogService,
  EmptyStateComponent,
  FormFieldComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';
import { forkJoin, map } from 'rxjs';

import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { PictureField } from '../../pictures/picture-field';
import { Session } from '../../session/session';
import { PeopleApi } from '../people/people-api';
import { ManagedMailboxesApi } from './managed-mailboxes-api';

/** Uma caixa: nome, endereços, quem acessa e exclusão. */
@Component({
  selector: 'app-managed-mailbox',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    EmptyStateComponent,
    FormFieldComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    ListComponent,
    ListItemComponent,
    PictureField,
    ReactiveFormsModule,
    RouterLink,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './managed-mailbox.html',
  styleUrl: './managed-mailboxes.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagedMailboxPage {
  private readonly api = inject(ManagedMailboxesApi);
  private readonly peopleApi = inject(PeopleApi);
  private readonly dialog = inject(DialogService);
  private readonly i18n = inject(I18n);
  private readonly user = inject(Session).user;
  private readonly builder = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly id = input.required<string>();

  protected readonly messages = this.i18n.messages;
  protected readonly naming = injectRequest();
  protected readonly addressing = injectRequest();
  protected readonly sharing = injectRequest();
  protected readonly leaving = injectRequest();
  protected readonly data = rxResource({
    stream: () =>
      forkJoin({
        mailboxes: this.api.list(),
        people: this.peopleApi.list().pipe(map(({ people }) => people)),
      }),
  });
  protected readonly mailbox = computed(() =>
    this.data.hasValue()
      ? this.data.value().mailboxes.find(({ id }) => id === this.id())
      : undefined,
  );
  protected readonly leavesOn = computed(() => {
    const deletesAt = this.mailbox()?.deletesAt;
    return deletesAt == null
      ? undefined
      : new Date(deletesAt).toLocaleDateString(this.i18n.locale(), { dateStyle: 'medium' });
  });
  /** Quem acessa e quem pode ser incluído. Uma conta desativada só aparece se já tem acesso. */
  protected readonly people = computed(() => {
    const members = new Set(this.mailbox()?.members.map(({ id }) => id));
    const people = this.data.hasValue() ? this.data.value().people : [];
    return people
      .map((person) => ({
        ...person,
        isMember: members.has(person.id),
        isSelf: person.id === this.user()?.id,
      }))
      .filter(({ isMember, status }) => isMember || status === 'active');
  });
  /** O último endereço incluído e se ele já recebe. */
  protected readonly added = signal<{ address: string; route: AddressRoute } | undefined>(
    undefined,
  );
  protected readonly isOwner = computed(() => this.user()?.role === 'owner');
  protected readonly nameForm = this.builder.group({
    name: ['', matchesSchema(mailboxNameRequestSchema.shape.name)],
  });
  protected readonly addressForm = this.builder.group({
    address: ['', matchesSchema(mailboxAddressSchema)],
  });

  constructor() {
    const name = computed(() => this.mailbox()?.name);
    effect(() => {
      const current = name();
      if (current === undefined) return;
      untracked(() => {
        this.nameForm.reset({ name: current });
      });
    });
  }

  protected async rename({ id }: ManagedMailbox): Promise<void> {
    if (this.naming.sending() || !readyToSend(this.nameForm, this.host)) return;
    const { name } = this.nameForm.getRawValue();
    await this.run(this.naming, () => this.api.rename(id, name));
  }

  protected async addAddress({ id }: ManagedMailbox, form: FormGroupDirective): Promise<void> {
    if (this.addressing.sending() || !readyToSend(this.addressForm, this.host)) return;
    const address = this.addressForm.getRawValue().address.trim().toLowerCase();
    this.added.set(undefined);
    const result = await this.addressing.run(() => this.api.addAddress(id, address));
    if (!result.ok) return;
    this.added.set({ address, route: result.value });
    this.data.reload();
    // Só `reset` deixaria o formulário como enviado, e o campo vazio apareceria com erro.
    form.resetForm();
  }

  protected async removeAddress({ id }: ManagedMailbox, address: string): Promise<void> {
    const texts = this.messages().managedMailboxes.removeAddress;
    if (await this.confirm(texts.title(address), texts.warning, texts.action, 'danger')) {
      this.added.set(undefined);
      await this.run(this.addressing, () => this.api.removeAddress(id, address));
    }
  }

  protected async include({ id }: ManagedMailbox, person: User, isSelf: boolean): Promise<void> {
    const { includeSelf, include } = this.messages().managedMailboxes;
    // Quem se inclui passa a ler as mensagens de outras pessoas: isso não pode ser sem querer.
    if (isSelf && !(await this.confirm(includeSelf.title, includeSelf.warning, include))) return;
    await this.run(this.sharing, () => this.api.addMember(id, person.id));
  }

  protected async exclude({ id }: ManagedMailbox, person: User): Promise<void> {
    await this.run(this.sharing, () => this.api.removeMember(id, person.id));
  }

  protected async close({ id, name }: ManagedMailbox): Promise<void> {
    const texts = this.messages().managedMailboxes.close;
    if (await this.confirm(texts.title(name), texts.warning, texts.action, 'danger')) {
      await this.run(this.leaving, () => this.api.changeStatus(id, 'deleting'));
    }
  }

  protected async reopen({ id }: ManagedMailbox): Promise<void> {
    await this.run(this.leaving, () => this.api.changeStatus(id, 'active'));
  }

  private async run(
    request: ReturnType<typeof injectRequest>,
    action: () => Promise<void>,
  ): Promise<boolean> {
    const { ok } = await request.run(action);
    if (ok) this.data.reload();
    return ok;
  }

  private confirm(
    title: string,
    message: string,
    confirmLabel: string,
    intent: 'primary' | 'danger' = 'primary',
  ): Promise<boolean> {
    const cancelLabel = this.messages().common.cancel;
    return this.dialog.confirm({ title, message, intent, confirmLabel, cancelLabel });
  }
}
