/** Desenhos e cores do Andoriko para quem não quer usar uma foto. */

/** `ink` é a cor do desenho, `soft` a mesma cor mais fraca, e `back` recorta com a cor do fundo. */
export type Tone = 'ink' | 'soft' | 'back';
export const SOFT_OPACITY = 0.45;

/** Os desenhos usam um quadrado deste lado, com uma folga em volta para caber no círculo. */
export const DRAWING_SIDE = 64;
export const DRAWING_MARGIN = 16;

const HEAD = 'M10 8 23 18H41L54 8V34A22 22 0 0 1 10 34Z';

export const DRAWINGS = {
  swallow: [
    [
      'ink',
      'M5 20C16 22 25 27 29.5 32L25 13l7 11 7-11-4.5 19C39 27 48 22 59 20 52 28 43 36 37 41c-1.5 4-3 7-5 10-2-3-3.5-6-5-10C21 36 12 28 5 20Z',
    ],
  ],
  envelope: [
    ['soft', 'M5 21 32 41 59 21V46a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5Z'],
    ['ink', 'M5 17a4 4 0 0 1 4-4H55a4 4 0 0 1 4 4L32 37Z'],
  ],
  plane: [
    ['ink', 'M59 6 4 29 20 37Z'],
    ['soft', 'M59 6 20 37V56L30 43Z'],
    ['ink', 'M59 6 30 43 45 52Z'],
  ],
  boat: [
    ['ink', 'M30 6V38H9Z'],
    ['soft', 'M34 14V38H54Z'],
    ['ink', 'M5 43H59L50 56H14Z'],
  ],
  mountain: [
    ['soft', 'M49 8a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z'],
    ['soft', 'M28 54 45 28 62 54Z'],
    ['ink', 'M2 54 24 16 46 54Z'],
    ['back', 'M24 16 17 28 21 31 24 28 27 31 31 28Z'],
  ],
  leaf: [
    ['ink', 'M10 53C4 26 22 8 57 7 59 40 40 60 10 53Z'],
    ['back', 'M6 60 42 21 44 23 10 61Z'],
  ],
  moon: [
    ['ink', 'M34 5A27 27 0 1 0 59 40 23 23 0 0 1 34 5Z'],
    ['soft', 'M49 8 51.5 15.5 59 18 51.5 20.5 49 28 46.5 20.5 39 18 46.5 15.5Z'],
  ],
  cat: [
    ['ink', HEAD],
    ['back', 'M23 27a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM41 27a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
    ['back', 'M28.5 40H35.5L32 45Z'],
  ],
} satisfies Record<string, readonly (readonly [Tone, string])[]>;
export type Drawing = keyof typeof DRAWINGS;

/** Cores de `styles/palette.css`, pelo nome da variável. */
export const AVATAR_COLORS = {
  blue: { back: '--shy-primary-600', ink: '--shy-primary-50' },
  sky: { back: '--shy-primary-200', ink: '--shy-primary-800' },
  night: { back: '--shy-primary-950', ink: '--shy-primary-200' },
  terracotta: { back: '--andoriko-terracotta-600', ink: '--shy-primary-50' },
  clay: { back: '--andoriko-terracotta-400', ink: '--shy-primary-950' },
  cloud: { back: '--shy-neutral-200', ink: '--shy-neutral-800' },
} satisfies Record<string, { back: string; ink: string }>;
export type AvatarColor = keyof typeof AVATAR_COLORS;

export const DRAWING_NAMES = Object.keys(DRAWINGS) as Drawing[];
export const COLOR_NAMES = Object.keys(AVATAR_COLORS) as AvatarColor[];
