import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { hasRole, type Role } from '@andoriko/contracts';
import {
  AlertComponent,
  AppShellComponent,
  BadgeComponent,
  ButtonComponent,
  DividerComponent,
  IconComponent,
  ScrollbarComponent,
  ThemeService,
} from '@shyland-dev/ui';

import { Commands, type Command } from './commands/commands';
import { Compact } from './compact';
import { Composer } from './compose/composer';
import { ComposerPanel } from './compose/composer-panel';
import { I18n } from './i18n/i18n';
import { Install } from './install/install';
import { Live } from './live/live';
import { MailNavigation } from './mail/mail-navigation';
import { DeviceNotifications } from './notifications/device-notifications';
import { keepAppOffline } from './offline/app-cache';
import { AppUpdates } from './offline/app-updates';
import { Connection } from './offline/connection';
import { RELOAD_AT, Session } from './session/session';

@Component({
  selector: 'app-root',
  imports: [
    AlertComponent,
    AppShellComponent,
    BadgeComponent,
    ButtonComponent,
    ComposerPanel,
    DividerComponent,
    IconComponent,
    MailNavigation,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ScrollbarComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly commands = inject(Commands);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly reloadAt = inject(RELOAD_AT);

  protected readonly composer = inject(Composer);
  protected readonly install = inject(Install);
  protected readonly updates = inject(AppUpdates);
  protected readonly isOnline = inject(Connection).isOnline;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly user = this.session.user;
  protected readonly signingOut = signal(false);
  protected readonly signOutFailed = signal(false);
  protected readonly messages = inject(I18n).messages;

  constructor() {
    // Criado aqui para o tema "sistema" acompanhar o dispositivo em qualquer página.
    inject(ThemeService);
    this.commands.register(() => this.pageCommands());
    this.commands.listen();
    const live = inject(Live);
    inject(DeviceNotifications);
    effect(() => {
      if (this.user()) {
        live.start();
        keepAppOffline();
      } else live.stop();
    });
  }

  protected can(minimum: Role): boolean {
    const user = this.user();
    return user !== undefined && hasRole(user, minimum);
  }

  protected openCommands(): void {
    this.commands.open();
  }

  protected async signOut(): Promise<void> {
    this.signOutFailed.set(false);
    // Sair recarrega a página, e o que ainda não foi salvo se perderia.
    if (this.composer.isOpen() && !(await this.composer.close())) return;
    this.signingOut.set(true);
    try {
      await this.session.signOut();
      this.reloadAt('/login');
    } catch {
      this.signOutFailed.set(true);
      this.signingOut.set(false);
    }
  }

  private pageCommands(): Command[] {
    if (this.user() === undefined) return [];
    const messages = this.messages();
    const { account, appearance, commands, health, security, signatures, signOut } = messages;
    const pages: { path: string; label: string; icon: string; minimum?: Role }[] = [
      { path: 'account', label: account.title, icon: 'person' },
      { path: 'signatures', label: signatures.title, icon: 'pen' },
      { path: 'filters', label: messages.filters.title, icon: 'funnel' },
      { path: 'spam', label: messages.spamSettings.title, icon: 'exclamation-octagon' },
      { path: 'retention', label: messages.retention.title, icon: 'hourglass-split' },
      { path: 'import', label: messages.importMail.title, icon: 'upload' },
      { path: 'export', label: messages.exportMail.title, icon: 'download' },
      { path: 'domains', label: messages.domains.title, icon: 'globe', minimum: 'owner' },
      { path: 'sending', label: messages.sendingDomains.title, icon: 'send', minimum: 'owner' },
      { path: 'appearance', label: appearance.title, icon: 'palette' },
      { path: 'security', label: security.title, icon: 'shield-lock' },
      {
        path: 'overview',
        label: messages.overview.title,
        icon: 'bar-chart',
        minimum: 'admin',
      },
      {
        path: 'mailboxes',
        label: messages.managedMailboxes.title,
        icon: 'mailbox',
        minimum: 'admin',
      },
      { path: 'people', label: messages.people.title, icon: 'people', minimum: 'admin' },
      {
        path: 'activities',
        label: messages.activities.title,
        icon: 'clock-history',
        minimum: 'admin',
      },
      { path: 'backup', label: messages.backup.title, icon: 'database-check', minimum: 'admin' },
      { path: 'installation', label: health.title, icon: 'activity' },
    ];
    const allowed = pages.filter(({ minimum = 'member' }) => this.can(minimum));
    const pageCommands = allowed.map(({ path, label, icon }) => ({
      id: `page-${path}`,
      label,
      icon,
      group: commands.settings,
      run: () => void this.router.navigate(['/settings', path]),
    }));
    return [
      {
        id: 'compose',
        label: this.messages().compose.write,
        icon: 'pencil-square',
        group: commands.mail,
        key: 'c',
        run: () => {
          this.composer.write();
        },
      },
      ...pageCommands,
      ...(this.updates.isReady()
        ? [
            {
              id: 'update',
              label: messages.updates.action,
              icon: 'arrow-clockwise',
              group: commands.settings,
              run: () => void this.updates.apply(),
            },
          ]
        : []),
      ...(this.install.isAvailable()
        ? [
            {
              id: 'install',
              label: this.messages().install.action,
              icon: 'download',
              group: commands.settings,
              run: () => void this.install.start(),
            },
          ]
        : []),
      {
        id: 'sign-out',
        label: signOut.action,
        icon: 'box-arrow-right',
        group: commands.settings,
        run: () => void this.signOut(),
      },
    ];
  }
}
