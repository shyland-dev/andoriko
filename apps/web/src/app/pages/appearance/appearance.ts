import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SegmentedComponent, SegmentedItemComponent, ThemeToggleComponent } from '@shyland-dev/ui';

import { I18n, isLocale, LOCALES } from '../../i18n/i18n';

@Component({
  selector: 'app-appearance',
  imports: [SegmentedComponent, SegmentedItemComponent, ThemeToggleComponent],
  templateUrl: './appearance.html',
  styleUrl: './appearance.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Appearance {
  private readonly i18n = inject(I18n);

  protected readonly messages = this.i18n.messages;
  protected readonly locale = this.i18n.locale;
  protected readonly locales = LOCALES;

  protected selectLocale(value: unknown): void {
    if (isLocale(value)) this.i18n.setLocale(value);
  }
}
