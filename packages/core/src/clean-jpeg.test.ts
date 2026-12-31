import { describe, expect, it } from 'vitest';

import { cleanJpeg } from './clean-jpeg';

const ascii = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0));
const segment = (marker: number, content: number[]) => {
  const size = content.length + 2;
  return [0xff, marker, size >> 8, size & 0xff, ...content];
};
const START = [0xff, 0xd8];
const END = [0xff, 0xd9];
const TABLES = [
  ...segment(0xdb, [0, 16, 11]),
  ...segment(0xc4, [0, 1, 2]),
  ...segment(0xdd, [0, 4]),
];
const frame = (
  height: number,
  width: number,
  { marker = 0xc0, precision = 8, components = 3 } = {},
) =>
  segment(marker, [
    ...[precision, height >> 8, height & 0xff, width >> 8, width & 0xff, components],
    ...Array.from({ length: 3 * components }, () => 1),
  ]);
/** `FF00` é um byte da imagem, e `FFD0` marca um reinício. */
const SCAN = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];

const clean = (bytes: number[]) => {
  const result = cleanJpeg(Uint8Array.from(bytes), 512);
  return result && [...result];
};
const IMAGE = [...START, ...TABLES, ...frame(512, 512), ...SCAN, ...END];

describe('cleanJpeg', () => {
  it('devolve igual a imagem que não tem nada a mais', () => {
    expect(clean(IMAGE)).toEqual(IMAGE);
  });

  it('tira local, miniatura, perfil, comentário e o que vem depois do fim', () => {
    const dirty = [
      ...START,
      ...segment(0xe0, ascii('JFIF\0')),
      ...segment(0xe1, [...ascii('Exif\0\0GPS'), ...IMAGE]),
      ...segment(0xe2, ascii('ICC_PROFILE')),
      ...TABLES,
      ...segment(0xfe, ascii('Rua das Flores')),
      ...frame(512, 512),
      ...segment(0xed, ascii('Photoshop')),
      ...SCAN,
      ...END,
      ...ascii('PK escondido'),
    ];
    expect(clean(dirty)).toEqual(IMAGE);
  });

  it('mantém todas as varreduras de uma imagem progressiva, sem o que há entre elas', () => {
    const progressive = frame(64, 64, { marker: 0xc2 });
    const more = [...segment(0xc4, [1, 2]), ...SCAN];
    const image = [...START, ...progressive, ...SCAN, ...more, ...END];
    const between = segment(0xe1, ascii('Exif'));
    expect(clean([...START, ...progressive, ...SCAN, ...between, ...more, ...END])).toEqual(image);
  });

  it('aceita FF repetido antes de um marcador', () => {
    expect(clean([...START, 0xff, 0xff, ...TABLES, ...frame(8, 8), ...SCAN, 0xff, ...END])).toEqual(
      [...START, ...TABLES, ...frame(8, 8), ...SCAN, ...END],
    );
  });

  it.each([
    ['vazio', []],
    [
      'com dados no intervalo',
      [...START, ...segment(0xdd, ascii('GPS')), ...frame(8, 8), ...SCAN, ...END],
    ],
    ['de outro tipo', ascii('<svg onload="x">')],
    ['PNG', [0x89, ...ascii('PNG\r\n')]],
    ['cortado na varredura', IMAGE.slice(0, -2)],
    ['cortado em um segmento', IMAGE.slice(0, 8)],
    ['cortado em um marcador', [...START, 0xff]],
    ['sem imagem', [...START, ...END]],
    ['sem varredura', [...START, ...frame(8, 8), ...END]],
    ['com a varredura antes do quadro', [...START, ...SCAN, ...frame(8, 8), ...END]],
    ['com dois quadros', [...START, ...frame(8, 8), ...frame(8, 8), ...SCAN, ...END]],
    ['que não é quadrado', [...START, ...frame(512, 500), ...SCAN, ...END]],
    ['sem tamanho', [...START, ...frame(0, 0), ...SCAN, ...END]],
    ['grande demais', [...START, ...frame(513, 513), ...SCAN, ...END]],
    ['com 12 bits por cor', [...START, ...frame(8, 8, { precision: 12 }), ...SCAN, ...END]],
    ['em CMYK', [...START, ...frame(8, 8, { components: 4 }), ...SCAN, ...END]],
    ['sem perda', [...START, ...frame(8, 8, { marker: 0xc3 }), ...SCAN, ...END]],
    ['com quadro curto', [...START, ...segment(0xc0, [8, 0, 8]), ...SCAN, ...END]],
    ['com segmento sem tamanho', [...START, 0xff, 0xe1, 0, 0, ...IMAGE.slice(2)]],
    ['com lixo entre os segmentos', [...START, 0x00, ...IMAGE.slice(2)]],
  ])('recusa um arquivo %s', (_case, bytes) => {
    expect(clean(bytes)).toBeUndefined();
  });
});
