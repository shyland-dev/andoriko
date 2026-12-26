import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FormGroupDirective, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { recoveryEmailRequestSchema, type SecurityState } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  DialogService,
  FormFieldComponent,
  InputComponent,
} from '@shyland-dev/ui';

import { readyToSend } from '../forms/ready-to-send';
import { injectRequest } from '../forms/request';
import { matchesSchema } from '../forms/schema-validator';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { SecurityApi } from './security-api';

/** Mostra, troca e remove o e-mail que recebe o link para trocar a senha. */
@Component({
  selector: 'app-recovery-email',
  imports: [
    AlertComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    ReactiveFormsModule,
    SettingsSection,
  ],
  templateUrl: './recovery-email.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryEmail {
  private readonly api = inject(SecurityApi);
  private readonly dialog = inject(DialogService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly i18n = inject(I18n);
  private readonly directive = viewChild.required(FormGroupDirective);

  readonly security = input.required<SecurityState>();
  readonly changed = output();

  protected readonly messages = this.i18n.messages;
  protected readonly request = injectRequest();
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', matchesSchema(recoveryEmailRequestSchema.shape.email)],
  });

  protected async send(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    const { email } = this.form.getRawValue();
    const { ok } = await this.request.run(() =>
      this.api.requestRecoveryEmail({ email, locale: this.i18n.locale() }),
    );
    if (!ok) return;
    this.directive().resetForm();
    this.changed.emit();
  }

  protected async remove(): Promise<void> {
    const texts = this.messages().recoveryEmail;
    const confirmed = await this.dialog.confirm({
      title: texts.remove,
      message: texts.removeWarning,
      intent: 'danger',
      confirmLabel: texts.remove,
      cancelLabel: this.messages().common.cancel,
    });
    if (!confirmed) return;
    const { ok } = await this.request.run(() => this.api.removeRecoveryEmail());
    if (ok) this.changed.emit();
  }
}
