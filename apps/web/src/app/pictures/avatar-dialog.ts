import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AlertComponent,
  ButtonComponent,
  DialogComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  ShyOverlayRef,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import { AvatarDrawing } from './avatar-drawing';
import { COLOR_NAMES, DRAWING_NAMES, type AvatarColor, type Drawing } from './avatars';
import { PictureCanvas } from './picture-canvas';

/** Fecha com a imagem do avatar escolhido, ou sem nada se a pessoa desistir. */
@Component({
  selector: 'app-avatar-dialog',
  imports: [
    AlertComponent,
    AvatarDrawing,
    ButtonComponent,
    DialogComponent,
    SegmentedComponent,
    SegmentedItemComponent,
  ],
  templateUrl: './avatar-dialog.html',
  styleUrl: './avatar-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarDialog {
  private readonly canvas = inject(PictureCanvas);
  private readonly overlay = inject<ShyOverlayRef<Blob>>(ShyOverlayRef);

  protected readonly messages = inject(I18n).messages;
  protected readonly drawings = DRAWING_NAMES;
  protected readonly colors = COLOR_NAMES;
  protected readonly drawing = signal<Drawing>('swallow');
  protected readonly color = signal<AvatarColor>('blue');
  protected readonly failed = signal(false);

  protected async confirm(): Promise<void> {
    try {
      this.close(await this.canvas.avatar(this.drawing(), this.color()));
    } catch {
      this.failed.set(true);
    }
  }

  protected close(picture?: Blob): void {
    void this.overlay.close(picture);
  }
}
