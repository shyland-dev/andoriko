import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { signInRequestSchema } from '@andoriko/contracts';
import { ButtonComponent, FormFieldComponent, InputComponent } from '@shyland-dev/ui';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { PasskeyApi } from '../../security/passkey-api';
import { PasskeyDevice } from '../../security/passkey-device';
import { Session } from '../../session/session';

@Component({
  selector: 'app-sign-in',
  imports: [
    AccessForm,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './sign-in.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignIn {
  private readonly session = inject(Session);
  private readonly passkeyApi = inject(PasskeyApi);
  private readonly router = inject(Router);
  private readonly builder = inject(NonNullableFormBuilder);

  protected readonly messages = inject(I18n).messages;
  protected readonly passkeySupported = inject(PasskeyDevice).supported();
  protected readonly request = injectRequest();
  /** A senha estava certa e a conta usa verificação em duas etapas. */
  protected readonly needsCode = signal(false);

  protected readonly form = this.builder.group({
    email: ['', matchesSchema(signInRequestSchema.shape.email)],
    password: ['', matchesSchema(signInRequestSchema.shape.password)],
  });
  protected readonly codeForm = this.builder.group({
    code: ['', matchesSchema(signInRequestSchema.shape.secondFactor.unwrap())],
  });

  protected async submit(): Promise<void> {
    const secondFactor = this.needsCode() ? this.codeForm.getRawValue().code : undefined;
    const result = await this.request.run(() =>
      this.session.signIn({ ...this.form.getRawValue(), secondFactor }),
    );
    if (result.ok) {
      await this.router.navigateByUrl('/');
    } else if (result.error.code === 'second_factor_required') {
      this.request.clear();
      this.needsCode.set(true);
    }
  }

  protected async usePasskey(): Promise<void> {
    const result = await this.request.run(async () => {
      await this.session.signInWithPasskey(await this.passkeyApi.prepareSignIn());
    });
    if (result.ok) await this.router.navigateByUrl('/');
  }

  protected restart(): void {
    this.request.clear();
    this.needsCode.set(false);
    this.codeForm.reset();
    this.form.controls.password.reset();
  }
}
