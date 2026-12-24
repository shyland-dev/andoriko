import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { MessageRow } from '@andoriko/contracts';
import { BadgeComponent, IconButtonComponent, IconComponent } from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';

/** Uma conversa na lista. */
@Component({
  selector: 'app-message-line',
  imports: [BadgeComponent, IconButtonComponent, IconComponent],
  templateUrl: './message-line.html',
  styleUrl: './message-line.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.unread]': 'row().unreadCount > 0' },
})
export class MessageLine {
  private readonly i18n = inject(I18n);

  readonly row = input.required<MessageRow>();
  /** A linha que o Tab alcança: só os botões dela entram na ordem do teclado. */
  readonly active = input(false, { transform: booleanAttribute });
  readonly selected = input(false, { transform: booleanAttribute });
  /** De onde veio, quando a lista junta caixas ou pastas. */
  readonly origins = input<readonly string[]>([]);

  readonly selectToggled = output<MouseEvent>();
  readonly starToggled = output();

  protected readonly messages = this.i18n.messages;
  protected readonly subject = computed(
    () => this.row().subject || this.messages().mailList.noSubject,
  );
  protected readonly senders = computed(
    () => this.row().senders.join(', ') || this.messages().mailList.noSender,
  );
  protected readonly received = computed(() => {
    const date = new Date(this.row().receivedAt);
    const locale = this.i18n.locale();
    return {
      iso: date.toISOString(),
      short: formatShort(date, new Date(), locale),
      full: date.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }),
    };
  });
}

/** Hora se for de hoje, dia e mês neste ano, e data completa nos demais. */
function formatShort(date: Date, now: Date, locale: string): string {
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(locale, { timeStyle: 'short' });
  }
  return date.getFullYear() === now.getFullYear()
    ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    : date.toLocaleDateString(locale, { dateStyle: 'short' });
}
