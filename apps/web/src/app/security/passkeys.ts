import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { passkeyRegistrationSchema, type Passkey } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  DialogService,
  FormFieldComponent,
  InputComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { readyToSend } from '../forms/ready-to-send';
import { injectRequest } from '../forms/request';
import { matchesSchema } from '../forms/schema-validator';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { PasskeyApi } from './passkey-api';
import { PasskeyDevice } from './passkey-device';

/** Lista, cadastra e remove as passkeys da própria conta. */
@Component({
  selector: 'app-passkeys',
  imports: [
    AlertComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    ListComponent,
    ListItemComponent,
    ReactiveFormsModule,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './passkeys.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Passkeys {
  private readonly api = inject(PasskeyApi);
  private readonly dialog = inject(DialogService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly i18n = inject(I18n);
  private readonly dateFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium' }),
  );

  protected readonly messages = this.i18n.messages;
  protected readonly supported = inject(PasskeyDevice).supported();
  protected readonly request = injectRequest();
  protected readonly passkeys = rxResource({ stream: () => this.api.list() });
  protected readonly adding = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', matchesSchema(passkeyRegistrationSchema.shape.name)],
  });

  protected describe({ createdAt, lastUsedAt }: Passkey): string {
    const texts = this.messages().passkeys;
    const format = this.dateFormat();
    const created = texts.createdOn(format.format(createdAt));
    const used = lastUsedAt === null ? texts.neverUsed : texts.usedOn(format.format(lastUsedAt));
    return `${created} ${used}`;
  }

  protected showForm(adding: boolean): void {
    this.request.clear();
    this.form.reset();
    this.adding.set(adding);
  }

  protected async add(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    const { name } = this.form.getRawValue();
    const result = await this.request.run(() => this.api.add(name));
    if (!result.ok) return;
    this.showForm(false);
    this.passkeys.reload();
  }

  protected async remove(passkey: Passkey): Promise<void> {
    const texts = this.messages().passkeys;
    const confirmed = await this.dialog.confirm({
      title: texts.removeTitle(passkey.name),
      message: texts.removeWarning,
      intent: 'danger',
      confirmLabel: texts.remove,
      cancelLabel: this.messages().common.cancel,
    });
    if (!confirmed) return;
    const result = await this.request.run(() => this.api.remove(passkey.id));
    if (result.ok) this.passkeys.reload();
  }
}
