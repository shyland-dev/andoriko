import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface Output {
  ok: boolean;
  stdout: string;
  /** Tudo o que foi escrito, para procurar códigos de erro e mostrar a causa. */
  text: string;
}

export interface Wrangler {
  /** Roda sem interação e devolve a saída. */
  capture(args: string[]): Promise<Output>;
  /** Roda ligado ao terminal, para o Wrangler poder perguntar. */
  attach(args: string[]): Promise<boolean>;
}

/** Usa o Wrangler que o Worker já fixa, sem depender do que estiver instalado no sistema. */
export function createWrangler(workerDirectory: string, accountId?: string): Wrangler {
  const manifest = createRequire(path.join(workerDirectory, 'package.json')).resolve(
    'wrangler/package.json',
  );
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { wrangler: string } };
  const script = path.join(path.dirname(manifest), bin.wrangler);
  const options = {
    // Fora do repositório, o Wrangler não acha o wrangler.jsonc e não tenta alterá-lo.
    cwd: tmpdir(),
    env: { ...process.env, ...(accountId !== undefined && { CLOUDFLARE_ACCOUNT_ID: accountId }) },
  };

  return {
    capture: (args) =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [script, ...args], {
          ...options,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let text = '';
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
          stdout += chunk;
          text += chunk;
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
          text += chunk;
        });
        child.on('error', reject);
        child.on('close', (code) => {
          resolve({ ok: code === 0, stdout, text });
        });
      }),
    attach: (args) =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [script, ...args], { ...options, stdio: 'inherit' });
        child.on('error', reject);
        child.on('close', (code) => {
          resolve(code === 0);
        });
      }),
  };
}
