import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Entrega o caminho de um arquivo com os segredos, que some quando a ação termina. */
export async function withSecretsFile<T>(
  content: string,
  action: (path: string) => Promise<T>,
): Promise<T> {
  const directory = mkdtempSync(path.join(tmpdir(), 'andoriko-'));
  try {
    const file = path.join(directory, 'secrets.json');
    writeFileSync(file, content, { mode: 0o600 });
    return await action(file);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
