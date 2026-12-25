import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { BACKUP_DAYS, hasRole, type Backup, type BackupId } from '@andoriko/contracts';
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

import { Compact } from '../../compact';
import { injectRequest } from '../../forms/request';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { describeMoment } from '../../mail/describe-date';
import { formatSize } from '../../mail/format-size';
import { Session } from '../../session/session';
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

  private readonly document = inject(DOCUMENT);
  private readonly session = inject(Session);

  protected readonly isOwner = computed(() => {
    const user = this.session.user();
    return user !== undefined && hasRole(user, 'owner');
  });
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly downloading = injectRequest();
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

  protected async download(id: BackupId): Promise<void> {
    const result = await this.downloading.run(() => this.api.prepareDownload(id));
    if (!result.ok) return;
    const link = this.document.createElement('a');
    link.href = result.value;
    link.download = '';
    link.click();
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
      date: describeMoment(startedAt, locale),
      moment: `${describeMoment(startedAt, locale)} · ${triggers[trigger]}`,
      outcome: outcomes[backup.status],
      counts:
        backup.status === 'complete'
          ? counts(backup.messages, backup.files, formatSize(backup.bytes, locale))
          : undefined,
    };
  }
}
