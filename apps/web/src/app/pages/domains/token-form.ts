import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { cloudflareTokenRequestSchema, type CloudflareTokenState } from '@andoriko/contracts';
import { ButtonComponent, DialogService, IconComponent } from '@shyland-dev/ui';

import { PasswordField } from '../../forms/password-field';
import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { DomainsApi } from './domains-api';
import { TOKEN_LINK } from './token-link';

/** Guarda, troca ou remove o token do Cloudflare. O valor só vai, nunca volta. */
@Component({
  selector: 'app-token-form',
  imports: [ButtonComponent, IconComponent, PasswordField, ReactiveFormsModule, SettingsSection],
  templateUrl: './token-form.html',
  styleUrl: './domains.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenForm {
  private readonly api = inject(DomainsApi);
  private readonly dialog = inject(DialogService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly state = input.required<CloudflareTokenState>();
  readonly changed = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly link = TOKEN_LINK;
  protected readonly request = injectRequest();
  protected readonly isStored = computed(() => this.state() !== 'missing');
  protected readonly form = inject(NonNullableFormBuilder).group({
    token: ['', matchesSchema(cloudflareTokenRequestSchema.shape.token)],
  });

  protected async save(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    const { token } = this.form.getRawValue();
    const { ok } = await this.request.run(() => this.api.saveToken(token));
    if (ok) this.changed.emit();
  }

  protected async remove(): Promise<void> {
    const { common, domains } = this.messages();
    const isConfirmed = await this.dialog.confirm({
      title: domains.token.removeTitle,
      message: domains.token.removeWarning,
      intent: 'danger',
      confirmLabel: domains.token.remove,
      cancelLabel: common.cancel,
    });
    if (!isConfirmed) return;
    const { ok } = await this.request.run(() => this.api.removeToken());
    if (ok) this.changed.emit();
  }
}
