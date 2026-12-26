import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ButtonComponent, IconComponent, SwitchComponent } from '@shyland-dev/ui';

import { injectRequest } from '../forms/request';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { Install } from '../install/install';
import { DeviceNotifications } from './device-notifications';

/** Liga e desliga as notificações deste aparelho. */
@Component({
  selector: 'app-notification-settings',
  imports: [ButtonComponent, IconComponent, SettingsSection, SwitchComponent],
  templateUrl: './notification-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationSettings {
  protected readonly install = inject(Install);
  protected readonly messages = inject(I18n).messages;
  protected readonly notifications = inject(DeviceNotifications);
  protected readonly request = injectRequest();

  protected readonly isReady = signal(false);
  protected readonly wasRefused = signal(false);

  constructor() {
    if (this.notifications.isSupported) void this.load();
  }

  protected async load(): Promise<void> {
    const result = await this.request.run(() => this.notifications.load());
    this.isReady.set(result.ok);
  }

  protected async enable(): Promise<void> {
    this.wasRefused.set(false);
    const result = await this.request.run(() => this.notifications.enable());
    this.wasRefused.set(result.ok && result.value === 'refused');
  }

  protected async disable(): Promise<void> {
    await this.request.run(() => this.notifications.disable());
  }

  protected async setShowsContent(showsContent: boolean): Promise<void> {
    await this.request.run(() => this.notifications.setShowsContent(showsContent));
  }
}
