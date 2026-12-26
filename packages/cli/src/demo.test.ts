import { describe, expect, it, vi } from 'vitest';

import { DEMO_ADDRESSES, writeDemoMail } from './demo-mail.ts';
import { DEMO_ACCOUNT, runDemo, type DemoEnvironment } from './demo.ts';
import { InstallError } from './install.ts';
import { messagesFor } from './messages.ts';

const NOW = Date.UTC(2026, 11, 24, 12);
const URL = 'http://localhost:8787';

/** Um Worker de mentira, que para quando mandam. */
function open(answer: (path: string) => Response, changes: Partial<DemoEnvironment> = {}) {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  const stop = vi.fn(() => {
    resolve(undefined);
  });
  const calls: { path: string; headers: Headers; body: string }[] = [];
  const printed: string[] = [];
  const environment: DemoEnvironment = {
    messages: messagesFor('pt-BR'),
    locale: 'pt-BR',
    print: (text) => {
      printed.push(text);
      // A pessoa encerra assim que vê o endereço.
      if (text.includes(URL)) stop();
    },
    buildWeb: () => Promise.resolve(true),
    findPort: () => Promise.resolve(8787),
    start: () => Promise.resolve({ stopped: promise, stop, readLog: () => 'saída do Worker' }),
    fetch: (input, init) => {
      const path = (input instanceof Request ? input.url : input.toString()).replace(
        `${URL}/api`,
        '',
      );
      const body = typeof init?.body === 'string' ? init.body : '';
      calls.push({ path, headers: new Headers(init?.headers), body });
      return Promise.resolve(answer(path));
    },
    ...changes,
  };
  return { environment, calls, printed, stop };
}

function answerAll(path: string): Response {
  if (path === '/setup') return new Response('{}', { headers: { 'Set-Cookie': 's=1; Path=/' } });
  if (path === '/session') return Response.json({ user: { id: 'ana' } });
  return Response.json({ id: 'caixa' });
}

describe('runDemo', () => {
  it('cria a conta e as caixas, põe as mensagens e mostra como entrar', async () => {
    const { environment, calls, printed, stop } = open(answerAll);
    await runDemo(environment);
    const writes = calls.slice(1);
    expect(writes[0]?.path).toBe('/setup');
    expect(writes.slice(1).every(({ headers }) => headers.get('Cookie') === 's=1')).toBe(true);
    expect(writes.every(({ headers }) => headers.get('Origin') === URL)).toBe(true);
    const sent = writes.filter(({ path }) => path.includes('/messages?'));
    expect(sent).toHaveLength(writeDemoMail('pt-BR', NOW).length);
    expect(printed.join('\n')).toContain(DEMO_ACCOUNT.password);
    expect(printed.at(-1)).toContain('apagados');
    expect(stop).toHaveBeenCalled();
  });

  it('encerra o Worker quando algo falha no meio', async () => {
    const { environment, stop } = open((path) =>
      path === '/setup' ? new Response('', { status: 500 }) : answerAll(path),
    );
    await expect(runDemo(environment)).rejects.toThrow('POST /setup');
    expect(stop).toHaveBeenCalled();
  });

  it('explica com a saída do Worker quando ele não sobe', async () => {
    const start = () =>
      Promise.resolve({
        stopped: Promise.resolve(),
        stop: vi.fn(),
        readLog: () => 'porta em uso',
      });
    const { environment } = open(() => new Response('', { status: 503 }), { start });
    await expect(runDemo(environment)).rejects.toThrow('porta em uso');
  });

  it('não sobe nada se a interface não for montada', async () => {
    const start = vi.fn<DemoEnvironment['start']>();
    const { environment } = open(answerAll, { start, buildWeb: () => Promise.resolve(false) });
    await expect(runDemo(environment)).rejects.toThrow(InstallError);
    expect(start).not.toHaveBeenCalled();
  });
});

describe('writeDemoMail', () => {
  it.each(['pt-BR', 'en'] as const)('só usa domínios reservados, em %s', (locale) => {
    const mail = writeDemoMail(locale, NOW);
    const addresses = mail.flatMap(({ raw }) => raw.match(/[\w.-]+@[\w.-]+/g) ?? []);
    expect(addresses.every((address) => /@example\.(com|net|org)$/.test(address))).toBe(true);
    expect(new Set(mail.map(({ mailbox }) => mailbox))).toEqual(
      new Set(Object.keys(DEMO_ADDRESSES)),
    );
  });

  it('vai da mais antiga à mais nova, sem data no futuro, e cada resposta vem depois', () => {
    const mail = writeDemoMail('en', NOW).map(({ raw }) => raw);
    const dates = mail.map((raw) => Date.parse(/^Date: (.*)$/m.exec(raw)?.[1] ?? ''));
    expect(dates).toEqual(dates.toSorted((a, b) => a - b));
    expect(Math.max(...dates)).toBeLessThan(NOW);
    const seen = new Set<string>();
    for (const raw of mail) {
      const answered = /^In-Reply-To: (.*)\r$/m.exec(raw)?.[1];
      if (answered !== undefined) expect(seen).toContain(answered);
      seen.add(/^Message-ID: (.*)\r$/m.exec(raw)?.[1] ?? '');
    }
  });
});
