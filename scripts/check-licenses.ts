import { execFileSync } from 'node:child_process';

import { findForbiddenPackages, parseLicenseReport, type Scope } from './licenses.ts';

/** Lê as licenças de todos os pacotes do monorepo. */
function readReport(scope: Scope) {
  const flag = scope === 'production' ? '--prod' : '--dev';
  const output = execFileSync('pnpm', ['-r', 'licenses', 'list', flag, '--json'], {
    encoding: 'utf8',
  });
  return parseLicenseReport(JSON.parse(output));
}

let failed = false;

for (const scope of ['production', 'development'] as const) {
  const packages = readReport(scope);
  // Lista vazia indicaria que a leitura quebrou, e a checagem passaria sem conferir nada.
  if (packages.length === 0) {
    console.error(`${scope}: nenhum pacote encontrado. Rode "pnpm install" antes.`);
    failed = true;
    continue;
  }

  const forbidden = findForbiddenPackages(packages, scope);
  for (const { name, license } of forbidden) {
    console.error(`${scope}: ${name} tem licença não permitida: ${license}`);
  }
  failed ||= forbidden.length > 0;
  console.log(`${scope}: ${packages.length.toString()} pacotes conferidos.`);
}

if (failed) {
  console.error('Licenças permitidas: docs/adr/0001-licenca-e-origem-do-codigo.md');
  process.exitCode = 1;
}
