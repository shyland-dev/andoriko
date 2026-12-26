import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { recoveryEmailConfirmationSchema } from '@andoriko/contracts';
import { AlertComponent, ButtonComponent, EmptyStateComponent } from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';

/**
 * Página do link de confirmação. Pede um clique: quem confere links antes de entregar o e-mail
 * abre a página, e isso não pode confirmar nada.
 */
@Component({
  selector: 'app-confirm-recovery-email',
  imports: [AlertComponent, ButtonComponent, EmptyStateComponent, RouterLink],
  templateUrl: './confirm-recovery-email.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmRecoveryEmail {
  private readonly http = inject(HttpClient);
  /** Fica depois do `#`, que o navegador não manda ao servidor. */
  private readonly token = inject(DOCUMENT).location.hash.slice(1);

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly state = signal<'open' | 'invalid' | 'done'>(
    recoveryEmailConfirmationSchema.shape.token.safeParse(this.token).success ? 'open' : 'invalid',
  );

  protected async confirm(): Promise<void> {
    const result = await this.request.run(() =>
      firstValueFrom(this.http.post('/api/recovery-email/confirm', { token: this.token })),
    );
    if (result.ok) this.state.set('done');
    else if (result.error.code === 'invalid_link') this.state.set('invalid');
  }
}
