import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent, EmptyStateComponent } from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import { AppUpdates } from '../../offline/app-updates';

@Component({
  selector: 'app-not-found',
  imports: [ButtonComponent, EmptyStateComponent, RouterLink],
  templateUrl: './not-found.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  protected readonly messages = inject(I18n).messages;

  constructor() {
    void inject(AppUpdates).retryOnNewVersion();
  }
}
