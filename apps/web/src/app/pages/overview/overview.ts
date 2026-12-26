import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { INCLUDED_EMAILS, MAX_DATABASE_BYTES, type FailedDelivery } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  ProgressComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { Compact } from '../../compact';
import { injectRequest } from '../../forms/request';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { describeMoment } from '../../mail/describe-date';
import { formatSize } from '../../mail/format-size';
import { DailyChart } from './daily-chart';
import { OverviewApi } from './overview-api';
import { VersionSection } from './version-section';

const OUTCOMES = ['delivered', 'delayed', 'bounced', 'complained', 'unknown'] as const;

/** Tráfego, entregas e limites da instalação, para quem administra. */
@Component({
  selector: 'app-overview',
  imports: [
    AlertComponent,
    ButtonComponent,
    DailyChart,
    IconComponent,
    ListComponent,
    ListItemComponent,
    ProgressComponent,
    RouterLink,
    SettingsSection,
    SkeletonComponent,
    VersionSection,
  ],
  templateUrl: './overview.html',
  styleUrl: './overview.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewPage {
  private readonly api = inject(OverviewApi);
  private readonly i18n = inject(I18n);

  protected readonly messages = this.i18n.messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly retrying = injectRequest();
  protected readonly data = rxResource({ stream: () => this.api.read() });
  protected readonly view = computed(() => {
    if (!this.data.hasValue()) return undefined;
    const overview = this.data.value();
    const locale = this.i18n.locale();
    const format = (value: number) => value.toLocaleString(locale);
    const { outcomes, usage } = this.messages().overview;
    return {
      ...overview,
      received: overview.days.map(({ date, received: total }) => ({ date, total })),
      sent: overview.days.map(({ date, sent: total }) => ({ date, total })),
      rows: overview.days.toReversed().map(({ date, received, sent }) => ({
        date,
        day: new Date(`${date}T00:00`).toLocaleDateString(locale, { dateStyle: 'medium' }),
        received: format(received),
        sent: format(sent),
      })),
      outcomes: OUTCOMES.map((kind) => ({
        kind,
        label: outcomes[kind],
        total: format(overview.outcomes[kind]),
      })),
      failed: overview.failedDeliveries.map((delivery) => ({
        ...delivery,
        detail: `${describeMoment(delivery.receivedAt, locale)} · ${formatSize(delivery.size, locale)}`,
      })),
      databaseShare: (overview.databaseBytes / MAX_DATABASE_BYTES) * 100,
      database: usage.database(
        formatSize(overview.databaseBytes, locale, 1000),
        formatSize(MAX_DATABASE_BYTES, locale, 1000),
      ),
      month: usage.month(format(overview.sentThisMonth), format(INCLUDED_EMAILS)),
    };
  });

  protected async retry({ id }: Pick<FailedDelivery, 'id'>): Promise<void> {
    const { ok } = await this.retrying.run(() => this.api.retry(id));
    if (ok) this.data.reload();
  }
}
