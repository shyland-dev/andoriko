/** Regras de CSS de docs/04-interface.md. */
const SHORTHANDS = [
  'animation',
  'background',
  '/^border(-(block|inline)(-(start|end))?|-(top|right|bottom|left))?$/',
  '/^border-(color|style|width|radius|image)$/',
  '/^border-(block|inline)-(color|style|width)$/',
  'columns',
  'column-rule',
  'flex',
  'flex-flow',
  'font',
  'gap',
  'grid',
  'grid-area',
  'grid-column',
  'grid-gap',
  'grid-row',
  'grid-template',
  '/^inset(-block|-inline)?$/',
  'list-style',
  '/^margin(-block|-inline)?$/',
  'mask',
  'outline',
  'overflow',
  '/^padding(-block|-inline)?$/',
  '/^place-/',
  'text-decoration',
  'transition',
];

export default {
  overrides: [
    { files: ['**/*.scss'], customSyntax: 'postcss-scss' },
    // A paleta da marca é o único lugar com cor literal.
    { files: ['**/styles/palette.css'], rules: { 'color-no-hex': null } },
  ],
  rules: {
    'property-disallowed-list': [
      SHORTHANDS,
      { message: (name) => `Escreva as propriedades longhand no lugar de "${name}"` },
    ],
    'unit-allowed-list': [
      ['%', 'fr', 'ms', 's', 'deg'],
      { message: (unit) => `Use calc(var(--shy-responsive-unit) * N) no lugar de "${unit}"` },
    ],
    'color-named': 'never',
    'color-no-hex': true,
    'function-disallowed-list': [
      ['/^(rgb|hsl)a?$/', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
      { message: () => 'Use uma cor dos tokens --shy-color-*' },
    ],
    'declaration-property-value-disallowed-list': [
      { '/.*/': ['/(^|[^-\\w])--(responsive|dynamic)-/'] },
      { message: () => 'Nome depreciado: use --shy-responsive-unit ou --shy-dynamic-*' },
    ],
    'selector-pseudo-class-disallowed-list': [
      ['hover'],
      { message: () => 'Use o mixin shy-state(hover) da lib, que só vale onde existe hover' },
    ],
  },
};
