import { DOCUMENT, inject, Injectable } from '@angular/core';
import { PICTURE_SIDE } from '@andoriko/contracts';

import { decodeImage } from '../compose/read-image';
import {
  AVATAR_COLORS,
  DRAWING_MARGIN,
  DRAWING_SIDE,
  DRAWINGS,
  SOFT_OPACITY,
  type AvatarColor,
  type Drawing,
} from './avatars';
import type { Crop } from './crop';

const QUALITY = 0.85;

/**
 * Desenha a foto como ela será guardada. O arquivo enviado sai do canvas, e não do original: local,
 * data e aparelho ficam para trás. É JPEG porque o Safari não grava WebP pelo canvas.
 */
@Injectable({ providedIn: 'root' })
export class PictureCanvas {
  private readonly document = inject(DOCUMENT);

  /** Devolve `undefined` se o navegador não conseguir mostrar o arquivo como imagem. */
  async read(file: File): Promise<HTMLImageElement | undefined> {
    const image = await decodeImage(file);
    // Um SVG sem medidas não tem o que recortar.
    return image && image.naturalWidth > 0 && image.naturalHeight > 0 ? image : undefined;
  }

  drawPhoto(canvas: HTMLCanvasElement, image: HTMLImageElement, { left, top, side }: Crop): void {
    // O JPEG não tem transparência: sem um fundo, ela viraria preto.
    const context = this.start(canvas, '--shy-neutral-50');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, left, top, side, side, 0, 0, PICTURE_SIDE, PICTURE_SIDE);
  }

  avatar(drawing: Drawing, color: AvatarColor): Promise<Blob> {
    const canvas = this.document.createElement('canvas');
    const { back, ink } = AVATAR_COLORS[color];
    const context = this.start(canvas, back);
    const scale = PICTURE_SIDE / (DRAWING_SIDE + 2 * DRAWING_MARGIN);
    const margin = DRAWING_MARGIN * scale;
    context.setTransform(scale, 0, 0, scale, margin, margin);
    for (const [tone, path] of DRAWINGS[drawing]) {
      context.globalAlpha = tone === 'soft' ? SOFT_OPACITY : 1;
      context.fillStyle = this.colorOf(tone === 'back' ? back : ink);
      context.fill(new Path2D(path));
    }
    return this.save(canvas);
  }

  save(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const done = (blob: Blob | null) => {
        if (blob === null) reject(new Error('O navegador não gerou a imagem'));
        else resolve(blob);
      };
      canvas.toBlob(done, 'image/jpeg', QUALITY);
    });
  }

  private start(canvas: HTMLCanvasElement, background: string): CanvasRenderingContext2D {
    canvas.width = PICTURE_SIDE;
    canvas.height = PICTURE_SIDE;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('O navegador não desenha imagens');
    context.fillStyle = this.colorOf(background);
    context.fillRect(0, 0, PICTURE_SIDE, PICTURE_SIDE);
    return context;
  }

  private colorOf(variable: string): string {
    return getComputedStyle(this.document.documentElement).getPropertyValue(variable).trim();
  }
}
