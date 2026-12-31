import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  SegmentedComponent,
  SegmentedItemComponent,
  SnackbarService,
  SwitchComponent,
  ThemeToggleComponent,
} from '@shyland-dev/ui';

import { Commands } from '../../commands/commands';
import { I18n, isLocale, LOCALES } from '../../i18n/i18n';

@Component({
  selector: 'app-appearance',
  imports: [SegmentedComponent, SegmentedItemComponent, SwitchComponent, ThemeToggleComponent],
  templateUrl: './appearance.html',
  styleUrl: './appearance.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Appearance {
  private readonly i18n = inject(I18n);
  private readonly snackbar = inject(SnackbarService);

  protected readonly commands = inject(Commands);
  protected readonly messages = this.i18n.messages;
  protected readonly locale = this.i18n.locale;
  protected readonly locales = LOCALES;

  protected async selectLocale(value: unknown): Promise<void> {
    if (!isLocale(value)) return;
    try {
      await this.i18n.setLocale(value);
    } catch {
      this.snackbar.show(this.messages().appearance.languageFailed, { intent: 'danger' });
    }
  }
}
