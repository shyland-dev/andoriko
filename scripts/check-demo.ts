import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { DEMO_ACCOUNT } from '../packages/cli/src/demo.ts';

/** Roda `pnpm andoriko demo` de verdade, entra nela e confere se nada sobra depois de encerrar. */

const findLeftovers = () =>
  readdirSync(tmpdir()).filter((name) => name.startsWith('andoriko-demo-'));

async function checkDemo(url: string): Promise<void> {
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

const before = findLeftovers();
let failure: unknown = new Error('A demonstração não mostrou o endereço');

const print = console.log;
console.log = (text: string) => {
  print(text);
  const url = /http:\/\/localhost:\d+/.exec(text)?.[0];
  if (url === undefined) return;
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

const leftovers = findLeftovers().filter((name) => !before.includes(name));
if (leftovers.length > 0) failure ??= new Error(`Sobrou ${leftovers.join(', ')}`);
if (failure !== undefined) {
  console.error(failure);
  process.exitCode = 1;
}
