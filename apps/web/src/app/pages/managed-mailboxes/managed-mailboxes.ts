import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { mailboxNameRequestSchema, type MailboxId } from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  EmptyStateComponent,
  FormFieldComponent,
  IconComponent,
  InputComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { ManagedMailboxesApi } from './managed-mailboxes-api';

/** Todas as caixas da instalação, para quem administra. */
@Component({
  selector: 'app-managed-mailboxes',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    EmptyStateComponent,
    FormFieldComponent,
    IconComponent,
    InputComponent,
    ListComponent,
    ListItemComponent,
    ReactiveFormsModule,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './managed-mailboxes.html',
  styleUrl: './managed-mailboxes.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagedMailboxes {
  private readonly api = inject(ManagedMailboxesApi);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly messages = this.i18n.messages;
  protected readonly request = injectRequest();
  protected readonly data = rxResource({ stream: () => this.api.list() });
  protected readonly mailboxes = computed(() =>
    this.data.hasValue()
      ? this.data.value().map(({ deletesAt, ...mailbox }) => ({
          ...mailbox,
          leavesOn:
            deletesAt === null
              ? undefined
              : new Date(deletesAt).toLocaleDateString(this.i18n.locale(), { dateStyle: 'medium' }),
        }))
      : undefined,
  );
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', matchesSchema(mailboxNameRequestSchema.shape.name)],
  });

  protected open(id: MailboxId): void {
    void this.router.navigate(['/settings/mailboxes', id]);
  }

  /** Abre a caixa criada: faltam os endereços e quem a acessa. */
  protected async create(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    const { name } = this.form.getRawValue();
    const result = await this.request.run(() => this.api.create(name));
    if (result.ok) this.open(result.value);
  }
}
