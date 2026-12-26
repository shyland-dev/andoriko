import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import {
  FormFieldComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';

/** Campo de senha ou chave com botão para conferir o que foi digitado. */
@Component({
  selector: 'app-password-field',
  imports: [
    FormFieldComponent,
    IconButtonComponent,
    IconComponent,
    InputComponent,
    ReactiveFormsModule,
  ],
  templateUrl: './password-field.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordField {
  readonly control = input.required<FormControl<string>>();
  /**
   * Diz ao gerenciador de senhas se é para preencher a atual ou sugerir uma nova. `external` é a de
   * outro serviço, em que a senha desta conta não serve.
   */
  readonly purpose = input.required<'current' | 'new' | 'external'>();
  readonly error = input.required<string>();
  readonly hint = input<string>();
  /** Padrão: "Senha". */
  readonly label = input<string>();

  protected readonly messages = inject(I18n).messages;
  protected readonly visible = signal(false);

  protected toggle(): void {
    this.visible.update((visible) => !visible);
  }
}
