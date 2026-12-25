import { once } from 'node:events';
import { existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { DemoWorker } from './demo.ts';
import { InstallError } from './install.ts';
import type { Messages } from './messages.ts';
import { createWrangler, startWrangler } from './wrangler.ts';

/** A porta de sempre ou, se ocupada, uma livre. */
export async function findPort(): Promise<number> {
  for (const wanted of [8787, 0]) {
    const server = createServer().listen(wanted, '127.0.0.1');
    try {
      await once(server, 'listening');
    } catch {
      continue;
    }
    const { port } = server.address() as AddressInfo;
    server.close();
    await once(server, 'close');
    return port;
  }
  throw new Error('Nenhuma porta livre em 127.0.0.1');
}

/** O banco, os arquivos e as chaves ficam em uma pasta temporária, que some no fim. */
export async function startDemo(
  workerDirectory: string,
  { demo }: Messages,
  port: number,
  variables: Record<string, string>,
): Promise<DemoWorker> {
  const directory = mkdtempSync(path.join(tmpdir(), 'andoriko-demo-'));
  const remove = () => {
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const log = path.join(directory, 'worker.log');
  const secrets = path.join(directory, 'demo.env');
  const lines = Object.entries(variables).map(([name, value]) => `${name}="${value}"`);
  writeFileSync(secrets, lines.join('\n'), { mode: 0o600 });
  const local = [
    '--config',
    path.join(workerDirectory, 'wrangler.jsonc'),
    '--persist-to',
    directory,
  ];

  const migrate = ['d1', 'migrations', 'apply', 'DB', '--local', ...local];
  const { ok, text } = await createWrangler(workerDirectory).capture(migrate);
  if (!ok) {
    remove();
    throw new InstallError(demo.failed(text));
  }
  // Só neste computador: outros da rede não abrem.
  const address = ['--ip', '127.0.0.1', '--port', port.toString()];
  const child = startWrangler(
    workerDirectory,
    ['dev', ...local, ...address, '--env-file', secrets],
    openSync(log, 'a'),
  );
  let output = '';
  const stopped = once(child, 'close').then(() => {
    output = readFileSync(log, 'utf8');
    remove();
  });
  const stop = () => {
    child.kill();
  };
  // O Ctrl+C também chega ao Wrangler. Aqui só se espera ele terminar, para apagar a pasta.
  process.on('SIGINT', stop).on('SIGTERM', stop);
  return {
    stopped,
    stop,
    readLog: () => (existsSync(log) ? readFileSync(log, 'utf8') : output),
  };
}
