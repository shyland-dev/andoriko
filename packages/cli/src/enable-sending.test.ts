import { beforeEach, expect, it } from 'vitest';

import { CloudflareError } from './cloudflare.ts';
import { enableDomain } from './enable-sending.ts';
import type { Environment } from './install.ts';
import { messagesFor } from './messages.ts';
import type { Output } from './wrangler.ts';

const ZONE = '023e105f4ecef8ad9ca31a8372d0c353';
const OTHER = '123e105f4ecef8ad9ca31a8372d0c353';
const OPTIONS = { domain: 'example.com', name: 'andoriko' };
const QUEUE = 'andoriko-outbound-events';
const ok = (stdout: string): Output => ({ ok: true, stdout, text: stdout });
const fail = (text: string): Output => ({ ok: false, stdout: '', text });

/** Formato real do Wrangler 4.177. */
const ZONES = `┌─────────────┬──────────────────────────────────┬─────────┐
│ zone        │ zone id                          │ enabled │
├─────────────┼──────────────────────────────────┼─────────┤
│ example.org │ ${OTHER} │ yes     │
├─────────────┼──────────────────────────────────┼─────────┤
│ example.com │ ${ZONE} │ yes     │
└─────────────┴──────────────────────────────────┴─────────┘
`;

let sending: Output;
let subscriptions: Output;
let dmarc: string | undefined;
let answer: string;
let printed: string;
let changes: string[];

function capture(args: string[]): Output {
  const command = args.join(' ');
  if (command.startsWith('whoami')) {
    return ok(JSON.stringify({ accounts: [{ id: 'conta', name: 'Pessoal' }] }));
  }
  if (command.startsWith('d1 list')) return ok('[{"uuid":"id","name":"andoriko"}]');
  if (command === 'email routing list') return ok(ZONES);
  if (command.startsWith('email sending settings')) return sending;
  if (command.startsWith('queues subscription list')) return subscriptions;
  if (/^(email sending enable|queues subscription create)/.test(command)) {
    changes.push(command);
    return ok('');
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
  readDmarc: () => Promise.resolve(dmarc),
} as unknown as Environment;

const SUBSCRIBE = `queues subscription create ${QUEUE} --source email.sending --events message.delivered,message.deferred,message.bounced,message.failed,message.rejected,message.complained --zone-id ${ZONE} --domain example.com --name ${QUEUE} example.com`;
const READY = ok('Email Sending for example.com:\n  Enabled:            true\n');

beforeEach(() => {
  sending = fail('No sending subdomain found for `example.com`.');
  subscriptions = ok('[]');
  dmarc = undefined;
  answer = 's';
  printed = '';
  changes = [];
});

it('mostra os registros e avisa do DMARC antes de ativar', async () => {
  answer = 'n';
  await enableDomain(environment, OPTIONS);
  expect(changes).toEqual([]);
  expect(printed).toContain('cf-bounce.example.com → route1.mx.cloudflare.net');
  expect(printed).toContain('_dmarc.example.com → v=DMARC1; p=reject;');
  expect(printed).toContain('podem passar a ser recusados');
});

it('ativa o envio e assina os avisos', async () => {
  await enableDomain(environment, OPTIONS);
  expect(changes).toEqual(['email sending enable example.com', SUBSCRIBE]);
});

it('mantém o DMARC que já existe', async () => {
  dmarc = 'v=DMARC1; p=none';
  await enableDomain(environment, OPTIONS);
  expect(printed).toContain('v=DMARC1; p=none');
  expect(printed).not.toContain('p=reject');
});

it('com o envio já ativo, só assina os avisos', async () => {
  sending = READY;
  await enableDomain(environment, OPTIONS);
  expect(changes).toEqual([SUBSCRIBE]);
  expect(printed).not.toContain('route1.mx');
});

it('com tudo pronto, não pergunta nem altera nada', async () => {
  sending = READY;
  subscriptions = ok('[{"source":{"type":"email.sending","domain":"example.com"}}]');
  answer = 'n';
  await enableDomain(environment, OPTIONS);
  expect(changes).toEqual([]);
  expect(printed).toContain('Pronto');
});

it('usa a zona do domínio acima', async () => {
  await enableDomain(environment, { ...OPTIONS, domain: 'mail.example.org' });
  expect(changes[1]).toContain(`--zone-id ${OTHER} --domain mail.example.org`);
});

it.each([
  ['domínio de fora', () => undefined, 'exemplo.net', 'não recebe e-mail'],
  [
    'instalação antiga',
    () => {
      subscriptions = fail(`Queue "${QUEUE}" does not exist.`);
    },
    'example.com',
    'pnpm andoriko install',
  ],
])('para sem alterar nada: %s', async (_, prepare, domain, text) => {
  prepare();
  await expect(enableDomain(environment, { ...OPTIONS, domain })).rejects.toThrow(text);
  expect(changes).toEqual([]);
});

it('uma resposta desconhecida interrompe', async () => {
  sending = ok('outro formato');
  await expect(enableDomain(environment, OPTIONS)).rejects.toThrow(CloudflareError);
  expect(changes).toEqual([]);
});
