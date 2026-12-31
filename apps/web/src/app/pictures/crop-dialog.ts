import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AlertComponent,
  ButtonComponent,
  DialogComponent,
  FormFieldComponent,
  SHY_OVERLAY_DATA,
  ShyOverlayRef,
  SliderComponent,
} from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';
import { moveCrop, startCrop, zoomCrop } from './crop';
import { PictureCanvas } from './picture-canvas';

/** Quanto cada seta do teclado anda, em partes da moldura. */
const KEY_STEP = 0.05;
const ARROWS: Partial<Record<string, readonly [across: number, down: number]>> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

/** Posiciona a foto no círculo. Fecha com a imagem recortada, ou sem nada se a pessoa desistir. */
@Component({
  selector: 'app-crop-dialog',
  imports: [AlertComponent, ButtonComponent, DialogComponent, FormFieldComponent, SliderComponent],
  templateUrl: './crop-dialog.html',
  styleUrl: './crop-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropDialog {
  private readonly image = inject<HTMLImageElement>(SHY_OVERLAY_DATA);
  private readonly canvas = inject(PictureCanvas);
  private readonly i18n = inject(I18n);
  private readonly overlay = inject<ShyOverlayRef<Blob>>(ShyOverlayRef);
  private readonly frame = viewChild.required<ElementRef<HTMLCanvasElement>>('frame');
  private readonly size = { width: this.image.naturalWidth, height: this.image.naturalHeight };
  private readonly crop = signal(startCrop(this.size));
  /** Onde o ponteiro estava, enquanto arrasta. */
  private last: { x: number; y: number } | undefined;

  protected readonly messages = this.i18n.messages;
  protected readonly maxZoom = 4;
  protected readonly zoom = computed(
    () => Math.min(this.size.width, this.size.height) / this.crop().side,
  );
  protected readonly failed = signal(false);
  protected readonly formatZoom = (zoom: number) =>
    zoom.toLocaleString(this.i18n.locale(), { style: 'percent' });

  constructor() {
    afterRenderEffect(() => {
      this.canvas.drawPhoto(this.frame().nativeElement, this.image, this.crop());
    });
  }

  protected changeZoom(zoom: number): void {
    this.crop.update((crop) => zoomCrop(this.size, crop, zoom));
  }

  protected grab({ clientX, clientY, isPrimary, pointerId }: PointerEvent): void {
    if (!isPrimary) return;
    this.frame().nativeElement.setPointerCapture(pointerId);
    this.last = { x: clientX, y: clientY };
  }

  protected drag({ clientX, clientY, isPrimary }: PointerEvent): void {
    if (!isPrimary || this.last === undefined) return;
    const side = this.frame().nativeElement.clientWidth;
    this.move((clientX - this.last.x) / side, (clientY - this.last.y) / side);
    this.last = { x: clientX, y: clientY };
  }

  protected release({ isPrimary }: PointerEvent): void {
    if (isPrimary) this.last = undefined;
  }

  protected press(event: KeyboardEvent): void {
    const step = ARROWS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    this.move(...step);
  }

  protected async confirm(): Promise<void> {
    try {
      this.close(await this.canvas.save(this.frame().nativeElement));
    } catch {
      this.failed.set(true);
    }
  }

  protected close(picture?: Blob): void {
    void this.overlay.close(picture);
  }

  private move(across: number, down: number): void {
    this.crop.update((crop) => moveCrop(this.size, crop, across, down));
  }
}
