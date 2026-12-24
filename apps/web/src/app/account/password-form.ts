import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { PASSWORD_MIN_LENGTH, passwordChangeSchema } from '@andoriko/contracts';
import { AlertComponent, ButtonComponent } from '@shyland-dev/ui';

import { PasswordField } from '../forms/password-field';
import { readyToSend } from '../forms/ready-to-send';
import { injectRequest } from '../forms/request';
import { matchesSchema } from '../forms/schema-validator';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { Session } from '../session/session';
import { AccountApi } from './account-api';

/** Troca a senha. A atual é pedida na confirmação de identidade. */
@Component({
  selector: 'app-password-form',
  imports: [AlertComponent, ButtonComponent, PasswordField, ReactiveFormsModule, SettingsSection],
  templateUrl: './password-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordForm {
  private readonly api = inject(AccountApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** A troca encerra as outras sessões. */
  readonly changed = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly user = inject(Session).user;
  protected readonly minimum = PASSWORD_MIN_LENGTH;
  protected readonly request = injectRequest();
  protected readonly saved = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', matchesSchema(passwordChangeSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    this.saved.set(false);
    const result = await this.request.run(() => this.api.changePassword(this.form.getRawValue()));
    if (!result.ok) return;
    this.form.reset();
    this.saved.set(true);
    this.changed.emit();
  }
}
