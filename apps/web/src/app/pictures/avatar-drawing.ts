import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import {
  AVATAR_COLORS,
  DRAWING_MARGIN,
  DRAWING_SIDE,
  DRAWINGS,
  SOFT_OPACITY,
  type AvatarColor,
  type Drawing,
} from './avatars';

const FULL_SIDE = DRAWING_SIDE + 2 * DRAWING_MARGIN;

/** Prévia de um avatar pronto, igual à imagem que será guardada. Decorativa: o nome fica ao lado. */
@Component({
  selector: 'app-avatar-drawing',
  templateUrl: './avatar-drawing.html',
  styleUrl: './avatar-drawing.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.background-color]': 'background()' },
})
export class AvatarDrawing {
  /** Sem ele, mostra só a cor. */
  readonly drawing = input<Drawing>();
  readonly color = input.required<AvatarColor>();

  protected readonly viewBox = [-DRAWING_MARGIN, -DRAWING_MARGIN, FULL_SIDE, FULL_SIDE].join(' ');
  protected readonly background = computed(() => `var(${AVATAR_COLORS[this.color()].back})`);
  protected readonly shapes = computed(() => {
    const drawing = this.drawing();
    if (drawing === undefined) return [];
    const { back, ink } = AVATAR_COLORS[this.color()];
    return DRAWINGS[drawing].map(([tone, path]) => ({
      path,
      fill: `var(${tone === 'back' ? back : ink})`,
      opacity: tone === 'soft' ? SOFT_OPACITY : 1,
    }));
  });
}
