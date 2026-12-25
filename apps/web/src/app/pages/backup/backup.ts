import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { BACKUP_DAYS, type Backup } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  EmptyStateComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
  SpinnerComponent,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { describeMoment } from '../../mail/describe-date';
import { formatSize } from '../../mail/format-size';
import { BackupApi } from './backup-api';

/** Intervalo entre as leituras enquanto uma cópia anda. */
const POLL_EVERY = 2_000;

/** As cópias de segurança da instalação, para quem administra. */
@Component({
  selector: 'app-backup',
  imports: [
    AlertComponent,
    ButtonComponent,
    EmptyStateComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SettingsSection,
    SkeletonComponent,
    SpinnerComponent,
  ],
  templateUrl: './backup.html',
  styleUrl: './backup.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupPage {
  private readonly api = inject(BackupApi);
  private readonly i18n = inject(I18n);

  protected readonly days = BACKUP_DAYS;
  protected readonly messages = this.i18n.messages;
  protected readonly starting = injectRequest();
  protected readonly data = rxResource({ stream: () => this.api.list() });
  protected readonly running = computed(() =>
    this.data.hasValue() ? this.data.value().find(({ status }) => status === 'running') : undefined,
  );
  protected readonly items = computed(() =>
    this.data.hasValue() ? this.data.value().map((backup) => this.describe(backup)) : undefined,
  );

  constructor() {
    effect((onCleanup) => {
      // Cada leitura traz um objeto novo, e isso marca a próxima.
      if (this.running() === undefined) return;
      const timer = setTimeout(() => this.data.reload(), POLL_EVERY);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }

  protected async start(): Promise<void> {
    await this.starting.run(() => this.api.start());
    this.data.reload();
  }

  private describe({ id, startedAt, trigger, ...backup }: Backup) {
    const { complete, counts, failures, phases, triggers } = this.messages().backup;
    const locale = this.i18n.locale();
    const outcomes = {
      running: phases[backup.phase],
      complete,
      failed:
        backup.failure === 'damaged'
          ? failures.damaged(backup.damaged)
          : failures[backup.failure ?? 'error'],
    };
    return {
      id,
      status: backup.status,
      moment: `${describeMoment(startedAt, locale)} · ${triggers[trigger]}`,
      outcome: outcomes[backup.status],
      counts:
        backup.status === 'complete'
          ? counts(backup.messages, backup.files, formatSize(backup.bytes, locale))
          : undefined,
    };
  }
}
