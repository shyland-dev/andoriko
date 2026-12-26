import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import type { ActiveSession } from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  DialogService,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { injectRequest } from '../forms/request';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { AccountApi } from './account-api';

/** Mostra onde a conta está aberta e encerra uma sessão ou todas as outras. */
@Component({
  selector: 'app-active-sessions',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './active-sessions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveSessions {
  private readonly api = inject(AccountApi);
  private readonly dialog = inject(DialogService);
  private readonly i18n = inject(I18n);
  private readonly formats = computed(() => {
    const locale = this.i18n.locale();
    return {
      date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }),
      dateTime: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    };
  });

  protected readonly messages = this.i18n.messages;
  protected readonly request = injectRequest();
  protected readonly sessions = rxResource({ stream: () => this.api.sessions() });

  reload(): void {
    this.sessions.reload();
  }

  protected nameOf({ browser, system }: ActiveSession): string {
    const texts = this.messages().sessions;
    if (browser !== null && system !== null) return texts.device(browser, system);
    return browser ?? system ?? texts.unknownDevice;
  }

  protected describe({ createdAt, lastSeenAt }: ActiveSession): string {
    const { date, dateTime } = this.formats();
    return this.messages().sessions.details(date.format(createdAt), dateTime.format(lastSeenAt));
  }

  protected async end(session: ActiveSession): Promise<void> {
    const result = await this.request.run(() => this.api.endSession(session.id));
    // Mesmo com erro: a sessão pode já ter sido encerrada em outro lugar.
    if (result.ok || result.error.code === 'not_found') {
      this.request.clear();
      this.reload();
    }
  }

  protected async endOthers(): Promise<void> {
    const texts = this.messages().sessions;
    const confirmed = await this.dialog.confirm({
      title: texts.endOthers,
      message: texts.endOthersWarning,
      intent: 'danger',
      confirmLabel: texts.endOthers,
      cancelLabel: this.messages().common.cancel,
    });
    if (!confirmed) return;
    const result = await this.request.run(() => this.api.endOtherSessions());
    if (result.ok) this.reload();
  }
}
