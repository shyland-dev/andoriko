import { setTimeout as sleep } from 'node:timers/promises';

import { DEMO_ADDRESSES, writeDemoMail, type DemoLocale, type DemoMailbox } from './demo-mail.ts';
import { InstallError, type Environment } from './install.ts';
import { createEncryptionKey, createPushKey, createSetupCode } from './secrets.ts';

/** A conta só existe neste computador, enquanto a demonstração está aberta. */
export const DEMO_ACCOUNT = {
  name: 'Ana Prado',
  email: DEMO_ADDRESSES.personal,
  password: 'andorinha de papel',
};
const START_TIMEOUT = 60_000;

export interface DemoWorker {
  /** Termina quando o Worker para, por Ctrl+C ou por falha. */
  stopped: Promise<void>;
  stop: () => void;
  /** O que o Worker escreveu, para explicar uma falha. */
  readLog: () => string;
}

export interface DemoEnvironment extends Pick<Environment, 'buildWeb' | 'messages' | 'print'> {
  locale: DemoLocale;
  fetch: typeof fetch;
  findPort: () => Promise<number>;
  /** Prepara um banco novo e sobe o Worker, sem usar conta nenhuma do Cloudflare. */
  start: (port: number, variables: Record<string, string>) => Promise<DemoWorker>;
}

async function waitUntilReady({ fetch }: DemoEnvironment, url: string, { stopped }: DemoWorker) {
  const deadline = Date.now() + START_TIMEOUT;
  let isRunning = true;
  while (isRunning && Date.now() < deadline) {
    const response = await fetch(`${url}/api/health`).catch(() => undefined);
    if (response?.ok === true) return true;
    isRunning = await Promise.race([sleep(250, true), stopped.then(() => false)]);
  }
  return false;
}

/** Usa a mesma API da tela: a demonstração não tem caminho próprio dentro do Worker. */
async function fill(environment: DemoEnvironment, url: string, code: string): Promise<void> {
  const { fetch, locale, messages } = environment;
  let cookie = '';
  const call = async (method: string, path: string, body?: object | string) => {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { Origin: url, ...(cookie !== '' && { Cookie: cookie }) },
      ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    if (!response.ok) throw new InstallError(messages.demo.failed(`${method} ${path}`));
    return response;
  };

  const created = await call('POST', '/setup', { code, ...DEMO_ACCOUNT });
  cookie = created.headers.get('Set-Cookie')?.split(';')[0] ?? '';
  const session = (await (await call('GET', '/session')).json()) as { user: { id: string } };

  const mailboxes = {} as Record<DemoMailbox, string>;
  for (const mailbox of ['personal', 'shop'] as const) {
    const name = messages.demo.mailboxes[mailbox];
    const { id } = (await (await call('POST', '/managed-mailboxes', { name })).json()) as {
      id: string;
    };
    await call('POST', `/managed-mailboxes/${id}/addresses`, { address: DEMO_ADDRESSES[mailbox] });
    await call('PUT', `/managed-mailboxes/${id}/members/${session.user.id}`);
    mailboxes[mailbox] = id;
  }
  // Uma por vez: a resposta só entra na conversa se a anterior já estiver lá.
  for (const { mailbox, raw } of writeDemoMail(locale, Date.now())) {
    await call('POST', `/mailboxes/${mailboxes[mailbox]}/messages?folder=inbox`, raw);
  }
}

/** Abre o Andoriko neste computador, com dados fictícios, até a pessoa encerrar. */
export async function runDemo(environment: DemoEnvironment): Promise<void> {
  const { messages, print } = environment;
  print(messages.building);
  if (!(await environment.buildWeb())) throw new InstallError(messages.demo.buildFailed);

  print(messages.demo.starting);
  const port = await environment.findPort();
  // O mesmo endereço no navegador e aqui: o Worker confere a origem de cada mudança.
  const url = `http://localhost:${port.toString()}`;
  const code = createSetupCode();
  const worker = await environment.start(port, {
    APP_URL: url,
    SETUP_CODE: code,
    ENCRYPTION_KEY: createEncryptionKey(),
    PUSH_KEY: createPushKey(),
  });
  try {
    if (!(await waitUntilReady(environment, url, worker))) {
      throw new InstallError(messages.demo.failed(worker.readLog()));
    }
    await fill(environment, url, code);
    print(messages.demo.ready(url, DEMO_ACCOUNT.email, DEMO_ACCOUNT.password));
    await worker.stopped;
  } finally {
    worker.stop();
    await worker.stopped;
  }
  print(messages.demo.ended);
}
