import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { DEMO_ACCOUNT } from '../packages/cli/src/demo.ts';

/** Roda `pnpm andoriko demo` de verdade, entra nela e confere se nada sobra depois de encerrar. */

/** Bem acima do normal, que é menos de dois minutos na CI. */
const TIMEOUT = 5 * 60_000;
setTimeout(() => {
  console.error('A demonstração não terminou a tempo');
  process.exit(1);
}, TIMEOUT).unref();

const findFolders = () => readdirSync(tmpdir()).filter((name) => name.startsWith('andoriko-demo-'));
const before = findFolders();
const findCreated = () => findFolders().filter((name) => !before.includes(name));

async function checkDemo(url: string): Promise<void> {
  // Sem isto, se a pasta mudasse de nome, a conferência do fim passaria sem olhar nada.
  if (findCreated().length === 0) throw new Error('A pasta temporária não foi encontrada');

  const page = await fetch(url);
  if (!page.ok || !(await page.text()).includes('<app-root')) throw new Error('A página não abriu');

  const { email, password } = DEMO_ACCOUNT;
  const session = await fetch(`${url}/api/session`, {
    method: 'POST',
    headers: { Origin: url },
    body: JSON.stringify({ email, password }),
  });
  if (!session.ok) throw new Error(`Entrar respondeu ${session.status.toString()}`);

  const cookie = session.headers.get('Set-Cookie')?.split(';')[0] ?? '';
  const mailboxes = await fetch(`${url}/api/mailboxes`, { headers: { Cookie: cookie } });
  const names = JSON.stringify(await mailboxes.json());
  if (!mailboxes.ok || !names.includes('example.org')) throw new Error('As caixas não vieram');
}

const isOpen = (url: string) =>
  fetch(url).then(
    () => true,
    () => false,
  );

let address = '';
let failure: unknown = new Error('A demonstração não mostrou o endereço');

const print = console.log;
console.log = (text: string) => {
  print(text);
  const url = /http:\/\/localhost:\d+/.exec(text)?.[0];
  if (url === undefined) return;
  address = url;
  void checkDemo(url)
    .then(
      () => {
        failure = undefined;
      },
      (error: unknown) => {
        failure = error;
      },
    )
    // O mesmo caminho do Ctrl+C. Um sinal de verdade não chega a outro processo no Windows.
    .finally(() => process.emit('SIGINT'));
};

process.argv = [...process.argv.slice(0, 2), 'demo'];
// Só termina quando a demonstração é encerrada.
await import('../packages/cli/src/main.ts');

const leftovers = findCreated();
if (leftovers.length > 0) failure ??= new Error(`Sobrou ${leftovers.join(', ')}`);
if (address !== '' && (await isOpen(address))) failure ??= new Error('O Worker continuou aberto');
if (failure !== undefined) {
  console.error(failure);
  process.exitCode = 1;
}
