import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PASSWORD_MIN_LENGTH, recoveryRequestSchema } from '@andoriko/contracts';
import { ButtonComponent, FormFieldComponent, InputComponent } from '@shyland-dev/ui';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import { injectRequest } from '../../forms/request';
import { SavedValues } from '../../forms/saved-values';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';

/** Volta a entrar com a chave de recuperação e define uma senha nova. */
@Component({
  selector: 'app-recover',
  imports: [
    AccessForm,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
    RouterLink,
    SavedValues,
  ],
  templateUrl: './recover.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Recover {
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  protected readonly newKey = signal<string | undefined>(undefined);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', matchesSchema(recoveryRequestSchema.shape.email)],
    recoveryKey: ['', matchesSchema(recoveryRequestSchema.shape.recoveryKey)],
    password: ['', matchesSchema(recoveryRequestSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    const result = await this.request.run(() => this.session.recover(this.form.getRawValue()));
    if (result.ok) this.newKey.set(result.value.recoveryKey);
  }

  protected async finish(): Promise<void> {
    this.session.forget();
    await this.router.navigateByUrl('/');
  }
}
