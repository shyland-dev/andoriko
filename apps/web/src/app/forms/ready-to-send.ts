import type { FormGroup } from '@angular/forms';

/** Se faltar algo, mostra os erros e leva o foco ao primeiro campo com problema. */
export function readyToSend(form: FormGroup, host: HTMLElement): boolean {
  if (form.valid) return true;
  form.markAllAsTouched();
  host.querySelector<HTMLElement>('input.ng-invalid')?.focus();
  return false;
}
