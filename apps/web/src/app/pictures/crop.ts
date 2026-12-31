export interface Size {
  width: number;
  height: number;
}

/** O quadrado da imagem que vira a foto, em pontos dela. */
export interface Crop {
  left: number;
  top: number;
  side: number;
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/** O quadrado nunca sai da imagem: assim a foto não tem borda vazia. */
const place = ({ width, height }: Size, { left, top, side }: Crop): Crop => ({
  left: clamp(left, width - side),
  top: clamp(top, height - side),
  side,
});

/** O maior quadrado, no meio. */
export function startCrop({ width, height }: Size): Crop {
  const side = Math.min(width, height);
  return { left: (width - side) / 2, top: (height - side) / 2, side };
}

/** Aproxima sem mudar o que está no meio. `zoom` 1 é o maior quadrado. */
export function zoomCrop(size: Size, crop: Crop, zoom: number): Crop {
  const side = Math.min(size.width, size.height) / zoom;
  const change = (crop.side - side) / 2;
  return place(size, { left: crop.left + change, top: crop.top + change, side });
}

/** Leva a imagem para o lado. `across` e `down` são partes do lado da moldura. */
export function moveCrop(size: Size, crop: Crop, across: number, down: number): Crop {
  return place(size, {
    left: crop.left - across * crop.side,
    top: crop.top - down * crop.side,
    side: crop.side,
  });
}
