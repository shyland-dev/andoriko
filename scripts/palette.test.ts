import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../apps/web/src/styles/palette.css', import.meta.url), 'utf8');
const colors = new Map(
  [...css.matchAll(/--(?:shy|andoriko)-([a-z]+-\d+):\s*(#[0-9a-f]{6});/g)].map(
    ([, name, value]) => [name, value],
  ),
);

/** Luminância relativa da WCAG 2.2. */
function luminance(name: string): number {
  const hex = name === 'white' ? '#ffffff' : colors.get(name);
  if (hex === undefined) throw new Error(`Cor ausente na paleta: ${name}`);
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(first: string, second: string): number {
  const [dark = 0, light = 0] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

// Pares usados pelos tokens semânticos da lib em cada tema.
const DARK_BACKGROUNDS = ['neutral-950', 'neutral-900', 'neutral-850'];
const LIGHT_BACKGROUNDS = ['white', 'neutral-50', 'neutral-100'];
const pairs = (texts: string[], backgrounds: string[]) =>
  texts.flatMap((text) => backgrounds.map((background) => [text, background] as const));

describe('contraste da paleta', () => {
  it.each([
    ['white', 'primary-600'] as const,
    ['primary-200', 'primary-950'] as const,
    ['primary-800', 'primary-50'] as const,
    ['neutral-50', 'neutral-700'] as const,
    ['neutral-900', 'neutral-300'] as const,
    ...pairs(
      ['neutral-50', 'neutral-300', 'neutral-400', 'primary-400', 'terracotta-400'],
      DARK_BACKGROUNDS,
    ),
    ...pairs(
      ['neutral-950', 'neutral-700', 'neutral-600', 'primary-600', 'terracotta-600'],
      LIGHT_BACKGROUNDS,
    ),
  ])('texto %s sobre %s tem pelo menos 4,5:1', (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ...pairs(['neutral-500'], [...DARK_BACKGROUNDS, ...LIGHT_BACKGROUNDS]),
    ['primary-600', 'neutral-950'] as const,
  ])('borda ou controle %s sobre %s tem pelo menos 3:1', (color, background) => {
    expect(contrast(color, background)).toBeGreaterThanOrEqual(3);
  });
});
