import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { totpConfirmationSchema, type TotpEnrollment } from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  DialogService,
  FormFieldComponent,
  InputComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { AccessForm } from '../../forms/access-form';
import { injectRequest } from '../../forms/request';
import { SavedValues } from '../../forms/saved-values';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Passkeys } from '../../security/passkeys';
import { QrCode } from '../../security/qr-code';
import { RecoveryEmail } from '../../security/recovery-email';
import { SecurityApi } from '../../security/security-api';

type View =
  | { name: 'overview' }
  | { name: 'enrolling'; enrollment: TotpEnrollment }
  | { name: 'codes'; values: string[] }
  | { name: 'key'; values: string[] };

@Component({
  selector: 'app-security',
  imports: [
    AccessForm,
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    Passkeys,
    QrCode,
    ReactiveFormsModule,
    RecoveryEmail,
    SavedValues,
    SkeletonComponent,
  ],
  templateUrl: './security.html',
  styleUrl: './security.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Security {
  private readonly api = inject(SecurityApi);
  private readonly dialog = inject(DialogService);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly state = rxResource({ stream: () => this.api.read() });
  protected readonly view = signal<View>({ name: 'overview' });
  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', matchesSchema(totpConfirmationSchema.shape.code)],
  });

  protected async beginTotp(): Promise<void> {
    const result = await this.request.run(() => this.api.beginTotp());
    if (!result.ok) return;
    this.form.reset();
    this.view.set({ name: 'enrolling', enrollment: result.value });
  }

  protected async confirmTotp(): Promise<void> {
    const { code } = this.form.getRawValue();
    const result = await this.request.run(() => this.api.confirmTotp(code));
    if (result.ok) this.view.set({ name: 'codes', values: result.value });
  }

  protected async disableTotp(): Promise<void> {
    const texts = this.messages().security;
    if (!(await this.confirm(texts.disableTotp, texts.disableTotpWarning, 'danger'))) return;
    const result = await this.request.run(() => this.api.disableTotp());
    if (result.ok) this.state.reload();
  }

  protected async renewCodes(): Promise<void> {
    const texts = this.messages().security;
    if (!(await this.confirm(texts.renewCodes, texts.renewCodesWarning))) return;
    const result = await this.request.run(() => this.api.renewRecoveryCodes());
    if (result.ok) this.view.set({ name: 'codes', values: result.value });
  }

  protected async renewKey(): Promise<void> {
    const texts = this.messages().security;
    if (!(await this.confirm(texts.renewKey, texts.renewKeyWarning))) return;
    const result = await this.request.run(() => this.api.renewRecoveryKey());
    if (result.ok) this.view.set({ name: 'key', values: [result.value] });
  }

  protected showOverview(): void {
    this.request.clear();
    this.state.reload();
    this.view.set({ name: 'overview' });
  }

  private confirm(
    title: string,
    message: string,
    intent: 'primary' | 'danger' = 'primary',
  ): Promise<boolean> {
    return this.dialog.confirm({
      title,
      message,
      intent,
      confirmLabel: title,
      cancelLabel: this.messages().common.cancel,
    });
  }
}
