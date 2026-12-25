import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  accountOpenedSchema,
  invitationAcceptSchema,
  invitationSchema,
  PASSWORD_MIN_LENGTH,
} from '@andoriko/contracts';
import {
  ButtonComponent,
  EmptyStateComponent,
  FormFieldComponent,
  InputComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { AccessForm } from '../../forms/access-form';
import { PasswordField } from '../../forms/password-field';
import { injectRequest } from '../../forms/request';
import { readRequestError } from '../../forms/request-error';
import { SavedValues } from '../../forms/saved-values';
import { matchesSchema } from '../../forms/schema-validator';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';

type State = 'loading' | 'invalid' | 'failed' | 'signed_in' | 'open';

/** Página de quem recebeu um convite: cria a conta e já entra. */
@Component({
  selector: 'app-invite',
  imports: [
    AccessForm,
    ButtonComponent,
    EmptyStateComponent,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
    SavedValues,
    SkeletonComponent,
  ],
  templateUrl: './invite.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitePage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  /** Fica depois do `#`, que o navegador não manda ao servidor. */
  private readonly token = inject(DOCUMENT).location.hash.slice(1);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  protected readonly state = signal<State>('loading');
  protected readonly recoveryKey = signal<string | undefined>(undefined);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', matchesSchema(invitationAcceptSchema.shape.name)],
    email: ['', matchesSchema(invitationAcceptSchema.shape.email)],
    password: ['', matchesSchema(invitationAcceptSchema.shape.password)],
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      // Aceitar trocaria a conta aberta neste navegador por outra, sem aviso.
      if ((await this.session.load()).status === 'signed_in') {
        this.state.set('signed_in');
        return;
      }
      const response = this.http.post<unknown>('/api/invitation', { token: this.token });
      const { name } = invitationSchema.parse(await firstValueFrom(response));
      this.form.controls.name.setValue(name);
      this.state.set('open');
    } catch (cause) {
      const { code } = readRequestError(cause);
      this.state.set(['invalid_invite', 'invalid_request'].includes(code) ? 'invalid' : 'failed');
    }
  }

  protected async submit(): Promise<void> {
    const body = { token: this.token, ...this.form.getRawValue() };
    const result = await this.request.run(async () =>
      accountOpenedSchema.parse(
        await firstValueFrom(this.http.post<unknown>('/api/invitation/accept', body)),
      ),
    );
    if (result.ok) this.recoveryKey.set(result.value.recoveryKey);
    else if (result.error.code === 'invalid_invite') this.state.set('invalid');
  }

  protected async finish(): Promise<void> {
    this.session.forget();
    await this.router.navigateByUrl('/');
  }
}
