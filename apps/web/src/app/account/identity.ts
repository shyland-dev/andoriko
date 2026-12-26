import { inject, Injectable } from '@angular/core';
import { DialogService } from '@shyland-dev/ui';

/** Abre o diálogo que confirma a identidade de quem já entrou. */
@Injectable({ providedIn: 'root' })
export class Identity {
  private readonly dialog = inject(DialogService);

  /** Resolve `false` se a pessoa desistir. */
  async confirm(): Promise<boolean> {
    const { IdentityDialog } = await import('./identity-dialog');
    return (await this.dialog.open(IdentityDialog).closed) === true;
  }
}
