import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Roda no build do Cloudflare. Baixa a última versão publicada do Andoriko e a publica nesta conta.
 * Uma falha ao baixar interrompe: publicar uma cópia antiga não combinaria com o banco já atualizado.
 */
const SOURCE = 'https://github.com/shyland-dev/andoriko.git';
const app = path.resolve(import.meta.dirname, 'app');
const download = mkdtempSync(path.join(tmpdir(), 'andoriko-'));

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
}

try {
  run('git', ['clone', '--quiet', '--depth', '1', '--branch', 'deploy', SOURCE, download]);
  rmSync(app, { recursive: true, force: true });
  cpSync(path.join(download, 'app'), app, { recursive: true });
  run('npm', ['ci', '--no-audit', '--no-fund'], app);
  run(process.execPath, ['cli/package-main.ts'], app);
} catch (error) {
  // O comando que falhou já mostrou a causa.
  process.exitCode = error.status || 1;
  if (!error.status) console.error(error);
} finally {
  rmSync(download, { recursive: true, force: true });
}
