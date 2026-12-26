import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAX_SCHEDULE_DAYS } from '@andoriko/contracts';
import {
  ButtonComponent,
  DateTimePickerComponent,
  DialogComponent,
  ShyOverlayRef,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import { suggestMoments } from './suggest-moments';

const MINUTE = 60_000;
/** Folga para a pessoa confirmar sem a hora ter passado. */
const SOONEST = 2 * MINUTE;

/** Fecha com a hora escolhida, ou sem nada se a pessoa desistir. */
@Component({
  selector: 'app-schedule-dialog',
  imports: [ButtonComponent, DateTimePickerComponent, DialogComponent],
  templateUrl: './schedule-dialog.html',
  styleUrl: './schedule-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleDialog {
  private readonly i18n = inject(I18n);
  private readonly overlay = inject<ShyOverlayRef<Date>>(ShyOverlayRef);

  protected readonly messages = this.i18n.messages;
  protected readonly locale = this.i18n.locale;
  protected readonly min = new Date(Date.now() + SOONEST);
  protected readonly max = new Date(Date.now() + (MAX_SCHEDULE_DAYS - 1) * 24 * 60 * MINUTE);
  protected readonly value = signal<Date | null>(null);
  protected readonly moments = computed(() =>
    suggestMoments(new Date()).map(({ kind, date }) => ({
      date,
      label: this.messages().compose.schedule[kind](
        date.toLocaleTimeString(this.locale(), { timeStyle: 'short' }),
      ),
    })),
  );

  protected close(date?: Date): void {
    void this.overlay.close(date);
  }
}
