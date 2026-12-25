import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  inject,
  input,
  signal,
} from '@angular/core';

import { I18n } from '../../i18n/i18n';

export interface DayCount {
  /** `AAAA-MM-DD`, no fuso de quem olha. */
  date: string;
  total: number;
}

/** Altura de uma coluna, em porcentagem do maior dia. */
@Directive({ selector: '[appBarHeight]', host: { '[style.block-size.%]': 'appBarHeight()' } })
export class BarHeight {
  readonly appBarHeight = input.required<number>();
}

/**
 * Colunas por dia, de uma série só. O valor do dia apontado aparece no lugar do total. Quem usa
 * leitor de tela lê a tabela da página, com os mesmos números.
 */
@Component({
  selector: 'app-daily-chart',
  imports: [BarHeight],
  templateUrl: './daily-chart.html',
  styleUrl: './daily-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DailyChart {
  private readonly i18n = inject(I18n);

  readonly heading = input.required<string>();
  readonly days = input.required<readonly DayCount[]>();

  protected readonly pointed = signal<number | undefined>(undefined);
  protected readonly max = computed(() => Math.max(...this.days().map(({ total }) => total)));
  protected readonly bars = computed(() => {
    const max = this.max();
    return this.days().map(({ date, total }) => ({
      date,
      total,
      height: (total / max) * 100,
    }));
  });
  protected readonly ends = computed(() => {
    const days = this.days();
    return [days[0], days.at(-1)].map((day) => (day ? this.describe(day.date) : ''));
  });
  protected readonly readout = computed(() => {
    const texts = this.i18n.messages().overview;
    const pointed = this.pointed();
    const day = pointed === undefined ? undefined : this.days()[pointed];
    if (day !== undefined) return { value: day.total, label: this.describe(day.date) };
    const value = this.days().reduce((sum, { total }) => sum + total, 0);
    return { value, label: texts.lastDays(this.days().length) };
  });
  protected readonly format = (value: number) => value.toLocaleString(this.i18n.locale());

  private describe(date: string): string {
    return new Date(`${date}T00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
    });
  }
}
