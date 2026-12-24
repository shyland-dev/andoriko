import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { HealthStatus } from '../../health/health-status';
import { I18n } from '../../i18n/i18n';

@Component({
  selector: 'app-installation',
  imports: [HealthStatus],
  templateUrl: './installation.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Installation {
  protected readonly messages = inject(I18n).messages;
}
