import { DatabaseSync } from 'node:sqlite';

import { beforeEach, expect, it } from 'vitest';

import { addAddress } from './add-address.ts';
import { CloudflareError } from './cloudflare.ts';
import type { Environment } from './install.ts';
import { messagesFor } from './messages.ts';
import type { Output } from './wrangler.ts';

const OPTIONS = { address: 'contato@example.com', mailbox: "Caixa d'água", name: 'andoriko' };
const ok = (stdout: string): Output => ({ ok: true, stdout, text: stdout });

/** Formato real do Wrangler 4.177. */
const ruleText = (address: string, target: string) => `Rule: 9366e173701b49cab7debb5df2a040e9
  Name:     Regra
  Enabled:  true
  Matchers: to:${address}
  Actions:  ${target}
  Priority: 0
`;
const CATCH_ALL = '\nCatch-all rule: enabled, action: worker:outro\n';

let database: DatabaseSync;
let rules: Map<string, string>;
let rulesOutput: (() => string) | undefined;
let routing: boolean;
let failing: string | undefined;
let installed: boolean;
let printed: string;
let created: string[][];
let answer: string;

function capture(args: string[]): Output {
  const command = args.join(' ');
  if (failing !== undefined && command.startsWith(failing)) {
    return { ok: false, stdout: '', text: 'sem rede' };
  }
  if (command.startsWith('whoami')) {
    return ok(JSON.stringify({ accounts: [{ id: 'conta', name: 'Pessoal' }] }));
  }
  if (command.startsWith('d1 list')) {
    return ok(JSON.stringify(installed ? [{ uuid: 'id', name: 'andoriko' }] : []));
  }
  if (command.startsWith('secret list')) return ok('[]');
  if (command.startsWith('email routing settings')) {
    return ok(
      `Email Routing for example.com:\n  Enabled:  ${String(routing)}\n  Status:   ready\n`,
    );
  }
  if (command.startsWith('email routing rules list')) {
    if (rulesOutput) return ok(rulesOutput());
    const list = [...rules].map(([address, target]) => ruleText(address, target)).join('\n');
    return ok((list || 'No custom routing rules found.\n') + CATCH_ALL);
  }
  if (command.startsWith('email routing rules create')) {
    created.push(args);
    rules.set(args[args.indexOf('--match-value') + 1] ?? '', `worker:${args.at(-1) ?? ''}`);
    return ok('Created routing rule');
  }
  if (command.startsWith('d1 execute')) {
    try {
      const results = (args.at(-1) ?? '')
        .split('; ')
        .map((sql) => ({ results: database.prepare(sql).all() }));
      return ok(JSON.stringify(results));
    } catch (error) {
      return { ok: false, stdout: '', text: String(error) };
    }
  }
  throw new Error(`Comando inesperado: ${command}`);
}

const environment = {
  messages: messagesFor('pt-BR'),
  accountId: undefined,
  wranglerFor: () => ({ capture: (args: string[]) => Promise.resolve(capture(args)) }),
  print: (text: string) => {
    printed += `${text}\n`;
  },
  ask: () => Promise.resolve(answer),
} as unknown as Environment;

const addresses = () =>
  database
    .prepare(
      'SELECT a.address, m.name, u.user_id FROM addresses a JOIN mailboxes m ON m.id = a.mailbox_id JOIN mailbox_members u ON u.mailbox_id = m.id',
    )
    .all()
    .map((row) => ({ ...row }));

beforeEach(() => {
  database = new DatabaseSync(':memory:');
  database.exec(`CREATE TABLE users (id TEXT, created_at INTEGER);
    CREATE TABLE mailboxes (id TEXT PRIMARY KEY, name TEXT, created_at INTEGER);
    CREATE TABLE mailbox_members (mailbox_id TEXT, user_id TEXT);
    CREATE TABLE addresses (address TEXT PRIMARY KEY, mailbox_id TEXT);
    INSERT INTO users VALUES ('dono', 1), ('outra', 2);`);
  rules = new Map([['antigo@example.com', 'worker:outro']]);
  rulesOutput = undefined;
  routing = true;
  failing = undefined;
  installed = true;
  printed = '';
  created = [];
  answer = 's';
});

it('cria a caixa do dono e a regra, sem tocar nas outras', async () => {
  await addAddress(environment, OPTIONS);
  expect(addresses()).toEqual([
    { address: 'contato@example.com', name: "Caixa d'água", user_id: 'dono' },
  ]);
  expect(created).toHaveLength(1);
  expect(rules.get('antigo@example.com')).toBe('worker:outro');
  expect(rules.get('contato@example.com')).toBe('worker:andoriko');
  expect(printed).toContain('Pronto: contato@example.com');
});

it('repetir não cria nada de novo', async () => {
  await addAddress(environment, OPTIONS);
  await addAddress(environment, OPTIONS);
  expect(addresses()).toHaveLength(1);
  expect(created).toHaveLength(1);
});

it('continua de onde parou quando a regra falha', async () => {
  failing = 'email routing rules create';
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow(CloudflareError);
  expect(addresses()).toHaveLength(1);
  failing = undefined;
  await addAddress(environment, OPTIONS);
  expect(addresses()).toHaveLength(1);
  expect(created).toHaveLength(1);
});

it('recusa um endereço que já tem regra, mesmo escrita em maiúsculas', async () => {
  rules.set('Contato@Example.com', 'forward:pessoa@example.org');
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow('forward:pessoa@example.org');
  expect(addresses()).toEqual([]);
  expect(created).toEqual([]);
});

it.each(['', 'formato novo', 'Rule: 1\n  Para: contato@example.com\n'])(
  'para quando não entende a lista de regras: "%s"',
  async (output) => {
    rulesOutput = () => output;
    await expect(addAddress(environment, OPTIONS)).rejects.toThrow(CloudflareError);
    expect(created).toEqual([]);
  },
);

it('não altera nada sem a confirmação', async () => {
  answer = '';
  await addAddress(environment, OPTIONS);
  expect(addresses()).toEqual([]);
  expect(created).toEqual([]);
});

it('explica o que falta antes de poder receber', async () => {
  const { messages } = environment;
  installed = false;
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow(messages.notInstalled('andoriko'));
  installed = true;
  routing = false;
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow(
    messages.routingOff('example.com'),
  );
  routing = true;
  database.exec('DELETE FROM users');
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow(messages.needsOwner);
  database.exec('DROP TABLE addresses');
  await expect(addAddress(environment, OPTIONS)).rejects.toThrow(messages.needsUpdate);
  expect(created).toEqual([]);
});
