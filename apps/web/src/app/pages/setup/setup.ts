import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PASSWORD_MIN_LENGTH, setupRequestSchema } from '@andoriko/contracts';
import { FormFieldComponent, InputComponent } from '@shyland-dev/ui';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import { injectRequest } from '../../forms/request';
import { SavedValues } from '../../forms/saved-values';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';

/** Primeira configuração: cria o dono da instalação com o código mostrado pela CLI. */
@Component({
  selector: 'app-setup',
  imports: [
    AccessForm,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
    SavedValues,
  ],
  templateUrl: './setup.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Setup {
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  protected readonly recoveryKey = signal<string | undefined>(undefined);

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', matchesSchema(setupRequestSchema.shape.code)],
    name: ['', matchesSchema(setupRequestSchema.shape.name)],
    email: ['', matchesSchema(setupRequestSchema.shape.email)],
    password: ['', matchesSchema(setupRequestSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    const result = await this.request.run(() => this.session.setUp(this.form.getRawValue()));
    if (result.ok) this.recoveryKey.set(result.value.recoveryKey);
    // Alguém já configurou, talvez em outra aba: o caminho agora é entrar.
    else if (result.error.code === 'setup_closed') await this.finish();
  }

  protected async finish(): Promise<void> {
    this.session.forget();
    await this.router.navigateByUrl('/');
  }
}
