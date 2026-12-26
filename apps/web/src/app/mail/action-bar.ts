import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { MessageChange } from '@andoriko/contracts';
import {
  ButtonComponent,
  IconButtonComponent,
  IconComponent,
  MenuComponent,
  MenuDirective,
  MenuItemComponent,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import type { MailAction } from './list-changes';

/** Com pouco espaço, as demais ficam no menu "⋯". */
const VISIBLE_WHEN_FOLDED = 3;

/** Botões das ações: com rótulo, ou só ícones quando falta espaço. */
@Component({
  selector: 'app-action-bar',
  imports: [
    ButtonComponent,
    IconButtonComponent,
    IconComponent,
    MenuComponent,
    MenuDirective,
    MenuItemComponent,
  ],
  templateUrl: './action-bar.html',
  styleUrl: './action-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActionBar {
  readonly actions = input.required<readonly MailAction[]>();
  /** Só ícones. */
  readonly narrow = input(false, { transform: booleanAttribute });
  /** Com rótulos, mas só as mais comuns à vista. */
  readonly folded = input(false, { transform: booleanAttribute });
  readonly chosen = output<MessageChange>();

  protected readonly messages = inject(I18n).messages;
  protected readonly visible = computed(() =>
    this.narrow() || this.folded() ? this.actions().slice(0, VISIBLE_WHEN_FOLDED) : this.actions(),
  );
  protected readonly hidden = computed(() => this.actions().slice(this.visible().length));
}
