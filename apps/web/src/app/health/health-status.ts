import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import { HealthApi } from './health-api';

/** Mostra se o banco e os arquivos da instalação respondem. */
@Component({
  selector: 'app-health-status',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    ListComponent,
    ListItemComponent,
    SkeletonComponent,
  ],
  templateUrl: './health-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HealthStatus {
  private readonly api = inject(HealthApi);

  protected readonly messages = inject(I18n).messages;
  protected readonly health = rxResource({ stream: () => this.api.read() });

  protected readonly checks = computed(() => {
    if (!this.health.hasValue()) return [];
    const { database, storage } = this.health.value().checks;
    const labels = this.messages().health;
    return [
      { name: labels.database, status: database },
      { name: labels.storage, status: storage },
    ];
  });
}
