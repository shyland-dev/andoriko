import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { ButtonComponent, EmptyStateComponent } from '@shyland-dev/ui';

import { HealthStatus } from '../../health/health-status';
import { I18n } from '../../i18n/i18n';
import { Connection } from '../../offline/connection';
import { RELOAD_AT } from '../../session/session';

/** Aparece quando não dá para saber se há uma sessão, com o estado de cada parte. */
@Component({
  selector: 'app-unavailable',
  imports: [ButtonComponent, EmptyStateComponent, HealthStatus],
  templateUrl: './unavailable.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Unavailable {
  private readonly location = inject(Location);
  private readonly reloadAt = inject(RELOAD_AT);

  protected readonly messages = inject(I18n).messages;
  protected readonly isOnline = inject(Connection).isOnline;

  constructor() {
    let wasOffline = false;
    effect(() => {
      if (!this.isOnline()) wasOffline = true;
      else if (wasOffline) this.retry();
    });
  }

  protected retry(): void {
    this.reloadAt(this.location.path() || '/');
  }
}
