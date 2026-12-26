import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PASSWORD_MIN_LENGTH, passwordResetSchema } from '@andoriko/contracts';
import { ButtonComponent, EmptyStateComponent } from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';

/** Página do link que foi por e-mail: escolhe outra senha. */
@Component({
  selector: 'app-reset-password',
  imports: [
    AccessForm,
    ButtonComponent,
    EmptyStateComponent,
    PasswordField,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './reset-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPassword {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  /** Fica depois do `#`, que o navegador não manda ao servidor. */
  private readonly token = inject(DOCUMENT).location.hash.slice(1);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  protected readonly state = signal<'open' | 'invalid' | 'done'>(
    passwordResetSchema.shape.token.safeParse(this.token).success ? 'open' : 'invalid',
  );
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', matchesSchema(passwordResetSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    const body = { token: this.token, ...this.form.getRawValue() };
    const result = await this.request.run(() =>
      firstValueFrom(this.http.post('/api/password-reset/complete', body)),
    );
    if (result.ok) {
      // A troca encerra as sessões, inclusive uma aberta neste navegador.
      this.session.forget();
      this.state.set('done');
    } else if (result.error.code === 'invalid_link') {
      this.state.set('invalid');
    }
  }
}
