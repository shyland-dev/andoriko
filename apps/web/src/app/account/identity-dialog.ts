import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { signInRequestSchema } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  DialogComponent,
  FormFieldComponent,
  InputComponent,
  ShyOverlayRef,
} from '@shyland-dev/ui';

import { PasswordField } from '../forms/password-field';
import { readyToSend } from '../forms/ready-to-send';
import { injectRequest } from '../forms/request';
import { matchesSchema } from '../forms/schema-validator';
import { I18n } from '../i18n/i18n';
import { PasskeyApi } from '../security/passkey-api';
import { PasskeyDevice } from '../security/passkey-device';
import { Session } from '../session/session';
import { AccountApi } from './account-api';

/** Fecha com `true` quando a identidade foi confirmada. */
@Component({
  selector: 'app-identity-dialog',
  imports: [
    AlertComponent,
    ButtonComponent,
    DialogComponent,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
  ],
  templateUrl: './identity-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdentityDialog {
  private readonly api = inject(AccountApi);
  private readonly passkeyApi = inject(PasskeyApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly overlay = inject<ShyOverlayRef<boolean>>(ShyOverlayRef);
  private readonly builder = inject(NonNullableFormBuilder);

  protected readonly messages = inject(I18n).messages;
  protected readonly user = inject(Session).user;
  protected readonly request = injectRequest();
  protected readonly passkeySupported = inject(PasskeyDevice).supported();
  protected readonly passkeys = rxResource({ stream: () => this.passkeyApi.list() });
  /** A senha estava certa e a conta usa verificação em duas etapas. */
  protected readonly needsCode = signal(false);

  protected readonly form = this.builder.group({
    password: ['', matchesSchema(signInRequestSchema.shape.password)],
  });
  protected readonly codeForm = this.builder.group({
    code: ['', matchesSchema(signInRequestSchema.shape.secondFactor.unwrap())],
  });

  protected async submit(): Promise<void> {
    const form = this.needsCode() ? this.codeForm : this.form;
    if (this.request.sending() || !readyToSend(form, this.host)) return;
    const { password } = this.form.getRawValue();
    const secondFactor = this.needsCode() ? this.codeForm.getRawValue().code : undefined;
    const result = await this.request.run(() => this.api.confirm({ password, secondFactor }));
    if (result.ok) {
      this.close(true);
    } else if (result.error.code === 'second_factor_required') {
      this.request.clear();
      this.needsCode.set(true);
    }
  }

  protected async usePasskey(): Promise<void> {
    const result = await this.request.run(async () => {
      await this.api.confirmWithPasskey(await this.passkeyApi.prepareConfirmation());
    });
    if (result.ok) this.close(true);
  }

  protected close(confirmed: boolean): void {
    void this.overlay.close(confirmed);
  }
}
