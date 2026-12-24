import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { AlertComponent, ButtonComponent, CardComponent } from '@shyland-dev/ui';

/** Cartão das telas de entrada: título, campos, erro da API e botão. */
@Component({
  selector: 'app-access-form',
  imports: [AlertComponent, ButtonComponent, CardComponent, ReactiveFormsModule],
  templateUrl: './access-form.html',
  styleUrl: './access-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessForm {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly form = input.required<FormGroup>();
  readonly heading = input.required<string>();
  readonly description = input<string>();
  readonly action = input.required<string>();
  readonly sending = input.required<boolean>();
  readonly error = input<string>();

  /** Só acontece com o formulário válido. */
  readonly submitted = output();

  protected submit(): void {
    if (this.sending()) return;
    if (this.form().valid) {
      this.submitted.emit();
      return;
    }
    this.form().markAllAsTouched();
    this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
  }
}
