import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { passwordResetRequestSchema, RESET_LINK_MINUTES } from '@andoriko/contracts';
import {
  ButtonComponent,
  EmptyStateComponent,
  FormFieldComponent,
  InputComponent,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { AccessForm } from '../../forms/access-form';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';

/** Pede o link para trocar a senha. Nunca diz se a conta existe. */
@Component({
  selector: 'app-forgot-password',
  imports: [
    AccessForm,
    ButtonComponent,
    EmptyStateComponent,
    FormFieldComponent,
    InputComponent,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './forgot-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);

  protected readonly messages = this.i18n.messages;
  protected readonly request = injectRequest();
  protected readonly linkMinutes = RESET_LINK_MINUTES;
  protected readonly sent = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', matchesSchema(passwordResetRequestSchema.shape.email)],
  });

  protected async submit(): Promise<void> {
    const body = { ...this.form.getRawValue(), locale: this.i18n.locale() };
    const { ok } = await this.request.run(() =>
      firstValueFrom(this.http.post('/api/password-reset', body)),
    );
    this.sent.set(ok);
  }
}
