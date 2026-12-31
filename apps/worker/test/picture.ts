import { exports } from 'cloudflare:workers';

import { ORIGIN } from './api';

const segment = (marker: number, content: number[]) => {
  const size = content.length + 2;
  return [0xff, marker, size >> 8, size & 0xff, ...content];
};
const letters = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0));

/** A estrutura de um JPEG quadrado, com uma imagem de mentira. */
export function jpeg({ side = 512, place = '', pixels = [1, 2, 3] } = {}): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...[0xff, 0xd8],
    ...(place === '' ? [] : segment(0xe1, letters(`Exif\0\0${place}`))),
    ...segment(0xc0, [8, side >> 8, side & 0xff, side >> 8, side & 0xff, 1, 1, 17, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    ...pixels,
    ...[0xff, 0xd9],
  ]);
}

export const sendPicture = (path: string, cookie: string, body: BodyInit = jpeg()) =>
  exports.default.fetch(`${ORIGIN}${path}`, {
    method: 'PUT',
    headers: { Origin: ORIGIN, Cookie: cookie, 'Content-Type': 'image/jpeg' },
    body,
  });
