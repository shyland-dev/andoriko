import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { EmptyStateComponent } from '@shyland-dev/ui';

import { HealthStatus } from '../../health/health-status';
import { I18n } from '../../i18n/i18n';

@Component({
  selector: 'app-home',
  imports: [EmptyStateComponent, HealthStatus],
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly messages = inject(I18n).messages;
}
