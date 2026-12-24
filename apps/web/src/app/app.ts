import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  AppShellComponent,
  ButtonComponent,
  IconComponent,
  ScrollbarComponent,
  ThemeService,
} from '@shyland-dev/ui';

import { I18n } from './i18n/i18n';

@Component({
  selector: 'app-root',
  imports: [
    AppShellComponent,
    ButtonComponent,
    IconComponent,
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
  protected readonly messages = inject(I18n).messages;

  constructor() {
    // Criado aqui para o tema "sistema" acompanhar o dispositivo em qualquer página.
    inject(ThemeService);
  }
}
