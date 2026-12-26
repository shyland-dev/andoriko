import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** Abaixo disto, o Safari do iPhone aproxima a página ao focar o campo, e não volta. */
const NO_ZOOM = 16;
const css = readFileSync(new URL('../apps/web/src/styles/brand.css', import.meta.url), 'utf8');
const editor = readFileSync(
  new URL('../apps/web/src/app/compose/rich-text.scss', import.meta.url),
  'utf8',
);
const [upright = NaN, sideways = NaN] = Array.from(
  css.matchAll(/--andoriko-field-font-size: calc\(var\(--shy-responsive-unit\) \* ([\d.]+)\)/g),
  ([, factor]) => Number(factor),
);

/** `--shy-responsive-unit` da lib: 0.1rem + 0.1vmin, com a raiz em 7,5 unidades. */
function unit(shortSide: number): number {
  const root = 7.5 * (0.1 * 16 + 0.001 * shortSide);
  return 0.1 * root + 0.001 * shortSide;
}

describe('tamanho da letra nos campos, no celular', () => {
  it.each([320, 375, 390, 430])('não aproxima a página em pé, com %i de largura', (width) => {
    expect(unit(width) * upright).toBeGreaterThanOrEqual(NO_ZOOM);
  });

  it.each([232, 331, 340, 380])('não aproxima a página deitado, com %i de altura', (height) => {
    expect(unit(height) * sideways).toBeGreaterThanOrEqual(NO_ZOOM);
  });

  it('vale para todos os campos da lib e para o editor', () => {
    for (const field of ['input', 'select', 'combobox', 'chip-input']) {
      expect(css).toContain(`--shy-${field}-font-size: var(--andoriko-field-font-size)`);
    }
    expect(editor).toContain('font-size: var(--andoriko-field-font-size, var(--shy-text-md))');
  });
});
