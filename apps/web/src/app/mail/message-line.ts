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
import { describeDate, isToday } from './describe-date';

/** Uma conversa na lista. */
@Component({
  selector: 'app-message-line',
  imports: [BadgeComponent, IconButtonComponent, IconComponent],
  templateUrl: './message-line.html',
  styleUrl: './message-line.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.unread]': 'row().unreadCount > 0',
    '[class.open]': 'open()',
    '[attr.aria-current]': 'open() || null',
  },
})
export class MessageLine {
  private readonly i18n = inject(I18n);

  readonly row = input.required<MessageRow>();
  /** A linha que o Tab alcança: só os botões dela entram na ordem do teclado. */
  readonly active = input(false, { transform: booleanAttribute });
  readonly selected = input(false, { transform: booleanAttribute });
  /** É a conversa aberta ao lado. */
  readonly open = input(false, { transform: booleanAttribute });
  /** De onde veio, quando a lista junta caixas ou pastas. */
  readonly origins = input<readonly string[]>([]);

  /** Nos enviados, as pessoas da linha são as que recebem. */
  readonly showsRecipients = input(false, { transform: booleanAttribute });

  readonly selectToggled = output<MouseEvent>();
  readonly starToggled = output();

  protected readonly messages = this.i18n.messages;
  protected readonly subject = computed(
    () => this.row().subject || this.messages().mailList.noSubject,
  );
  protected readonly people = computed(() => {
    const people = this.row().people.join(', ');
    const { mailList, message } = this.messages();
    if (this.showsRecipients()) return people ? mailList.to(people) : message.noRecipients;
    return people || mailList.noSender;
  });
  protected readonly received = computed(() => {
    const { receivedAt, folder } = this.row();
    const locale = this.i18n.locale();
    const date = describeDate(receivedAt, locale);
    if (folder !== 'scheduled' || isToday(receivedAt)) return date;
    // Do que tem hora marcada, só o dia não basta.
    const time = new Date(receivedAt).toLocaleTimeString(locale, { timeStyle: 'short' });
    return { ...date, short: `${date.short}, ${time}` };
  });
}
