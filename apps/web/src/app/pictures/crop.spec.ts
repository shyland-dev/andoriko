import { moveCrop, startCrop, zoomCrop } from './crop';

const WIDE = { width: 400, height: 200 };
const TALL = { width: 100, height: 300 };

describe('crop', () => {
  it('começa com o maior quadrado, no meio', () => {
    expect(startCrop(WIDE)).toEqual({ left: 100, top: 0, side: 200 });
    expect(startCrop(TALL)).toEqual({ left: 0, top: 100, side: 100 });
  });

  it('aproxima e afasta sem mudar o meio', () => {
    const near = zoomCrop(WIDE, startCrop(WIDE), 2);
    expect(near).toEqual({ left: 150, top: 50, side: 100 });
    expect(zoomCrop(WIDE, near, 1)).toEqual(startCrop(WIDE));
  });

  it('acompanha o dedo: a imagem para a direita mostra o que estava à esquerda', () => {
    expect(moveCrop(WIDE, startCrop(WIDE), 0.25, 0)).toEqual({ left: 50, top: 0, side: 200 });
  });

  it('não passa da borda ao mover nem ao afastar', () => {
    expect(moveCrop(WIDE, startCrop(WIDE), 9, -9)).toEqual({ left: 0, top: 0, side: 200 });
    expect(moveCrop(WIDE, startCrop(WIDE), -9, 9)).toEqual({ left: 200, top: 0, side: 200 });
    const corner = { left: 350, top: 150, side: 50 };
    expect(zoomCrop(WIDE, corner, 1)).toEqual({ left: 200, top: 0, side: 200 });
  });
});
