import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { profileSchema } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  FormFieldComponent,
  InputComponent,
} from '@shyland-dev/ui';

import { readyToSend } from '../forms/ready-to-send';
import { injectRequest } from '../forms/request';
import { matchesSchema } from '../forms/schema-validator';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { Session } from '../session/session';

@Component({
  selector: 'app-profile-form',
  imports: [
    AlertComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    ReactiveFormsModule,
    SettingsSection,
  ],
  templateUrl: './profile-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileForm {
  private readonly session = inject(Session);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly saved = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.session.user()?.name ?? '', matchesSchema(profileSchema.shape.name)],
    email: [this.session.user()?.email ?? '', matchesSchema(profileSchema.shape.email)],
  });

  protected async submit(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    this.saved.set(false);
    const result = await this.request.run(() => this.session.saveProfile(this.form.getRawValue()));
    if (!result.ok) return;
    // A API tira espaços e passa o e-mail para minúsculas.
    this.form.reset({ name: result.value.name, email: result.value.email });
    this.saved.set(true);
  }
}
