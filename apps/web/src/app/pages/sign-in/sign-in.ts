import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { signInRequestSchema } from '@andoriko/contracts';
import { FormFieldComponent, InputComponent } from '@shyland-dev/ui';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import {
  describeRequestError,
  readRequestError,
  type RequestError,
} from '../../forms/request-error';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';

@Component({
  selector: 'app-sign-in',
  imports: [AccessForm, FormFieldComponent, InputComponent, PasswordField, ReactiveFormsModule],
  templateUrl: './sign-in.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignIn {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly failure = signal<RequestError | undefined>(undefined);

  protected readonly messages = inject(I18n).messages;
  protected readonly sending = signal(false);
  protected readonly error = computed(() => {
    const failure = this.failure();
    return failure && describeRequestError(failure, this.messages());
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', matchesSchema(signInRequestSchema.shape.email)],
    password: ['', matchesSchema(signInRequestSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    this.failure.set(undefined);
    this.sending.set(true);
    try {
      await this.session.signIn(this.form.getRawValue());
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.failure.set(readRequestError(error));
    } finally {
      this.sending.set(false);
    }
  }
}
