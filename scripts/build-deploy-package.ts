import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { buildPackageBase, buildPackageTemplate } from '../packages/cli/src/package-config.ts';

/**
 * Monta o que o botão "Deploy to Cloudflare" usa. Precisa de `pnpm build` antes.
 * Uso: node scripts/build-deploy-package.ts <pasta vazia>
 *
 * - `andoriko/`: o que o Cloudflare copia para a conta da pessoa. Não muda mais depois disso.
 * - `app/`: a versão compilada, que cada build baixa.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const WORKER = path.join(ROOT, 'apps/worker');
const CLI = path.join(ROOT, 'packages/cli');

const [target] = process.argv.slice(2);
if (target === undefined) throw new Error('Informe a pasta de destino.');
const output = path.resolve(target);
mkdirSync(output, { recursive: true });
if (readdirSync(output).length > 0) throw new Error(`A pasta ${output} não está vazia.`);
const app = path.join(output, 'app');
const copy = path.join(output, 'andoriko');

function readManifest(directory: string): { version: string; license: string } {
  const text = readFileSync(path.join(directory, 'package.json'), 'utf8');
  return JSON.parse(text) as { version: string; license: string };
}
const installed = (directory: string, name: string) =>
  readManifest(path.join(directory, 'node_modules', name)).version;

const config = readFileSync(path.join(WORKER, 'wrangler.jsonc'), 'utf8');
const template = buildPackageTemplate(config);

cpSync(path.join(import.meta.dirname, 'deploy-template'), copy, { recursive: true });
cpSync(path.join(ROOT, 'LICENSE'), path.join(copy, 'LICENSE'));
writeFileSync(path.join(copy, 'wrangler.jsonc'), template);

mkdirSync(app);
cpSync(path.join(ROOT, 'LICENSE'), path.join(app, 'LICENSE'));
cpSync(path.join(WORKER, 'dist/index.js'), path.join(app, 'worker.js'));
cpSync(path.join(ROOT, 'apps/web/dist/web/browser'), path.join(app, 'public'), { recursive: true });
cpSync(path.join(WORKER, 'migrations'), path.join(app, 'migrations'), {
  recursive: true,
  filter: (source) => path.basename(source) !== 'meta',
});
cpSync(path.join(CLI, 'src'), path.join(app, 'cli'), {
  recursive: true,
  filter: (source) => !source.endsWith('.test.ts'),
});
writeFileSync(path.join(app, 'wrangler.template.json'), template);
writeFileSync(path.join(app, 'wrangler.json'), buildPackageBase(config));

const { version, license } = readManifest(ROOT);
const manifest = {
  name: 'andoriko-app',
  version,
  private: true,
  license,
  type: 'module',
  dependencies: {
    'jsonc-parser': installed(CLI, 'jsonc-parser'),
    wrangler: installed(WORKER, 'wrangler'),
  },
};
writeFileSync(path.join(app, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
execFileSync('npm', ['install', '--package-lock-only', '--no-audit', '--no-fund'], {
  cwd: app,
  stdio: 'inherit',
});
console.log(`Pacote ${version} em ${output}`);
