import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PASSWORD_MIN_LENGTH, setupRequestSchema } from '@andoriko/contracts';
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

/** Primeira configuração: cria o dono da instalação com o código mostrado pela CLI. */
@Component({
  selector: 'app-setup',
  imports: [AccessForm, FormFieldComponent, InputComponent, PasswordField, ReactiveFormsModule],
  templateUrl: './setup.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Setup {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly failure = signal<RequestError | undefined>(undefined);

  protected readonly messages = inject(I18n).messages;
  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  protected readonly sending = signal(false);
  protected readonly error = computed(() => {
    const failure = this.failure();
    return failure && describeRequestError(failure, this.messages());
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', matchesSchema(setupRequestSchema.shape.code)],
    name: ['', matchesSchema(setupRequestSchema.shape.name)],
    email: ['', matchesSchema(setupRequestSchema.shape.email)],
    password: ['', matchesSchema(setupRequestSchema.shape.password)],
  });

  protected async submit(): Promise<void> {
    this.failure.set(undefined);
    this.sending.set(true);
    try {
      await this.session.setUp(this.form.getRawValue());
      await this.router.navigateByUrl('/');
    } catch (error) {
      await this.handleFailure(readRequestError(error));
    } finally {
      this.sending.set(false);
    }
  }

  private async handleFailure(failure: RequestError): Promise<void> {
    this.failure.set(failure);
    if (failure.code !== 'setup_closed') return;
    // Alguém já configurou, talvez em outra aba: o caminho agora é entrar.
    try {
      await this.session.refresh();
      await this.router.navigateByUrl('/login');
    } catch {
      // Sem resposta, o erro já mostrado continua na tela.
    }
  }
}
