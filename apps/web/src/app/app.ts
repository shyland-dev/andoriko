import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  AlertComponent,
  AppShellComponent,
  ButtonComponent,
  DividerComponent,
  IconComponent,
  ScrollbarComponent,
  ThemeService,
} from '@shyland-dev/ui';

import { I18n } from './i18n/i18n';
import { MailNavigation } from './mail/mail-navigation';
import { RELOAD_AT, Session } from './session/session';

@Component({
  selector: 'app-root',
  imports: [
    AlertComponent,
    AppShellComponent,
    ButtonComponent,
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
  private readonly session = inject(Session);
  private readonly reloadAt = inject(RELOAD_AT);

  protected readonly user = this.session.user;
  protected readonly signingOut = signal(false);
  protected readonly signOutFailed = signal(false);
  protected readonly messages = inject(I18n).messages;

  constructor() {
    // Criado aqui para o tema "sistema" acompanhar o dispositivo em qualquer página.
    inject(ThemeService);
  }

  protected async signOut(): Promise<void> {
    this.signOutFailed.set(false);
    this.signingOut.set(true);
    try {
      await this.session.signOut();
      this.reloadAt('/login');
    } catch {
      this.signOutFailed.set(true);
      this.signingOut.set(false);
    }
  }
}
