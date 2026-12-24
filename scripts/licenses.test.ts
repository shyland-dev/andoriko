import { describe, expect, it } from 'vitest';

import { findForbiddenPackages, isLicenseAllowed, parseLicenseReport } from './licenses.ts';

describe('isLicenseAllowed', () => {
  it.each([
    'MIT',
    'Apache-2.0',
    'MIT OR GPL-3.0-only',
    '(GPL-2.0-only OR MIT)',
    '(MIT AND ISC)',
    'GPL-3.0-only AND ISC OR MIT',
  ])('aceita %s em produção', (expression) => {
    expect(isLicenseAllowed(expression, 'production')).toBe(true);
  });

  it.each([
    'GPL-3.0-only',
    'AGPL-3.0-or-later',
    'LGPL-3.0-or-later',
    'MIT AND GPL-3.0-only',
    '(MIT OR ISC) AND GPL-3.0-only',
    'Unknown',
    'UNLICENSED',
    'SEE LICENSE IN LICENSE.md',
    '',
    '(MIT',
    'MIT ISC',
  ])('recusa "%s" em qualquer escopo', (expression) => {
    expect(isLicenseAllowed(expression, 'production')).toBe(false);
    expect(isLicenseAllowed(expression, 'development')).toBe(false);
  });

  it('aceita MPL-2.0 só em desenvolvimento', () => {
    expect(isLicenseAllowed('MPL-2.0', 'development')).toBe(true);
    expect(isLicenseAllowed('MPL-2.0', 'production')).toBe(false);
  });
});

describe('parseLicenseReport', () => {
  it('junta os pacotes e aponta os proibidos', () => {
    const packages = parseLicenseReport({
      MIT: [{ name: 'a' }],
      'GPL-3.0-only': [{ name: 'b' }],
    });
    expect(packages).toHaveLength(2);
    expect(findForbiddenPackages(packages, 'production')).toEqual([
      { name: 'b', license: 'GPL-3.0-only' },
    ]);
  });

  it.each([null, 'texto', { MIT: 'a' }, { MIT: [{}] }])(
    'falha com formato inesperado',
    (report) => {
      expect(() => parseLicenseReport(report)).toThrow(TypeError);
    },
  );
});
