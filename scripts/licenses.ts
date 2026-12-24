export type Scope = 'production' | 'development';

export interface PackageLicense {
  name: string;
  license: string;
}

const PRODUCTION_LICENSES = [
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'OFL-1.1',
];

/** Aceitas só em ferramentas de desenvolvimento, que não são distribuídas com o produto. */
const DEVELOPMENT_LICENSES = [
  ...PRODUCTION_LICENSES,
  'BlueOak-1.0.0',
  'CC-BY-4.0',
  'CC0-1.0',
  'MPL-2.0',
  'PSF-2.0',
];

/**
 * Avalia uma expressão SPDX: em `OR` basta uma licença permitida, em `AND` todas precisam ser.
 * `AND` tem precedência, e o que não for reconhecido é recusado.
 */
export function isLicenseAllowed(expression: string, scope: Scope): boolean {
  const allowed = scope === 'production' ? PRODUCTION_LICENSES : DEVELOPMENT_LICENSES;
  const tokens = expression.match(/[()]|[^\s()]+/g) ?? [];
  let position = 0;

  function parseOr(): boolean {
    let result = parseAnd();
    while (tokens[position] === 'OR') {
      position += 1;
      const right = parseAnd();
      result = result || right;
    }
    return result;
  }

  function parseAnd(): boolean {
    let result = parseTerm();
    while (tokens[position] === 'AND') {
      position += 1;
      const right = parseTerm();
      result = result && right;
    }
    return result;
  }

  function parseTerm(): boolean {
    const token = tokens[position];
    position += 1;
    if (token !== '(') return token !== undefined && allowed.includes(token);
    const result = parseOr();
    const closed = tokens[position] === ')';
    position += 1;
    return result && closed;
  }

  const result = parseOr();
  return result && position === tokens.length;
}

export function findForbiddenPackages(packages: PackageLicense[], scope: Scope): PackageLicense[] {
  return packages.filter(({ license }) => !isLicenseAllowed(license, scope));
}

/** Converte a saída de `pnpm licenses list --json`, que agrupa os pacotes por licença. */
export function parseLicenseReport(report: unknown): PackageLicense[] {
  if (typeof report !== 'object' || report === null) {
    throw new TypeError('Formato inesperado na lista de licenças do pnpm');
  }
  return Object.entries(report).flatMap(([license, packages]: [string, unknown]) => {
    if (!Array.isArray(packages)) {
      throw new TypeError(`Formato inesperado na licença ${license}`);
    }
    return packages.map((item: unknown) => {
      if (
        typeof item !== 'object' ||
        item === null ||
        !('name' in item) ||
        typeof item.name !== 'string'
      ) {
        throw new TypeError(`Pacote sem nome na licença ${license}`);
      }
      return { name: item.name, license };
    });
  });
}
