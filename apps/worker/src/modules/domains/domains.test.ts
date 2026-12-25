import {
  activityPageSchema,
  domainDiagnosisSchema,
  domainListSchema,
  type DomainDiagnosis,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, resetDatabase, SETUP } from '../../../test/api';

const TOKEN = 'token_de_teste-0123456789abcdef';
const ZONE = '0123456789abcdef0123456789abcdef';
const PATH = '/api/domains/example.com';
const run = (sql: string) => env.DB.prepare(sql).run();

const rule = (value: string | null, action: string, target?: string, enabled = true) => ({
  enabled,
  priority: 0,
  matchers: [value === null ? { type: 'all' } : { type: 'literal', field: 'to', value }],
  actions: [{ type: action, ...(target !== undefined && { value: [target] }) }],
});

const MX = '10 route1.mx.cloudflare.net.';
const READY_DNS: Record<string, string[]> = {
  'MX example.com': [MX],
  'MX cf-bounce.example.com': [MX],
  'TXT cf-bounce.example.com': ['"v=spf1 include:_spf.mx" ".cloudflare.net ~all"'],
  'TXT cf-bounce._domainkey.example.com': ['"v=DKIM1; k=rsa; p=MIIB"'],
  'TXT _dmarc.example.com': ['"v=DMARC1; p=reject; sp=quarantine"'],
};

/** O Cloudflare e o DNS, com o que cada teste muda. */
function fakeCloudflare(
  changes: {
    zones?: { id: string; name: string; status: string }[];
    routing?: object;
    rules?: object[];
    dns?: Record<string, string[]>;
    status?: (path: string) => number;
  } = {},
) {
  const { zones = [{ id: ZONE, name: 'example.com', status: 'active' }] } = changes;
  const { routing = { enabled: true, status: 'ready', support_subaddress: true } } = changes;
  const { rules = [], dns = READY_DNS, status = () => 200 } = changes;
  const requests: { method: string; path: string; authorization: string | null }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const authorization = request.headers.get('Authorization');
    requests.push({ method: request.method, path: url.pathname, authorization });
    if (url.hostname === 'cloudflare-dns.com') {
      const type = url.searchParams.get('type') ?? '';
      const data = dns[`${type} ${url.searchParams.get('name') ?? ''}`];
      const code = type === 'MX' ? 15 : 16;
      const Answer = data?.map((item) => ({ type: code, data: item }));
      return Promise.resolve(Response.json({ Status: data ? 0 : 3, Answer }));
    }
    const path = url.pathname.replace('/client/v4', '');
    if (status(path) !== 200) return Promise.resolve(new Response('{}', { status: status(path) }));
    if (path.endsWith('/email/routing')) return Promise.resolve(Response.json({ result: routing }));
    const all: object[] = path === '/zones' ? zones : rules;
    const page = Number(url.searchParams.get('page'));
    const size = Number(url.searchParams.get('per_page'));
    return Promise.resolve(
      Response.json({
        result: all.slice((page - 1) * size, page * size),
        result_info: { total_count: all.length },
      }),
    );
  });
  return requests;
}

let owner: string;
const save = (token = TOKEN) =>
  call('PUT', '/api/cloudflare-token', { cookie: owner, body: { token } });
async function list() {
  const response = await call('GET', '/api/domains', { cookie: owner });
  return domainListSchema.parse(await response.json());
}
async function diagnose(changes: Parameters<typeof fakeCloudflare>[0]): Promise<DomainDiagnosis> {
  fakeCloudflare();
  await save();
  vi.restoreAllMocks();
  fakeCloudflare(changes);
  const response = await call('GET', PATH, { cookie: owner });
  expect(response.status).toBe(200);
  return domainDiagnosisSchema.parse(await response.json());
}

beforeEach(async () => {
  await resetDatabase();
  await run("DELETE FROM settings WHERE key = 'cloudflare_token'");
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Ana', 1), ('m2', 'X', 1)");
  await run("UPDATE mailboxes SET deletes_at = 9e15 WHERE id = 'm2'");
  await run(
    "INSERT INTO addresses VALUES ('ana@example.com', 'm1'), ('oi@example.com', 'm1'), ('x@example.com', 'm2')",
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('token do Cloudflare', () => {
  it('guarda cifrado, registra e nunca devolve', async () => {
    const requests = fakeCloudflare();
    expect((await save(` ${TOKEN} `)).status).toBe(204);
    expect(requests.every(({ authorization }) => authorization === `Bearer ${TOKEN}`)).toBe(true);
    const stored = JSON.stringify((await env.DB.prepare('SELECT * FROM settings').all()).results);
    expect(stored).toContain('cloudflare_token');
    expect(stored).not.toContain(TOKEN);
    const answers = await Promise.all(
      ['/api/domains', PATH, '/api/activities'].map(async (path) =>
        (await call('GET', path, { cookie: owner })).text(),
      ),
    );
    expect(answers.join()).not.toContain(TOKEN);
    expect(answers[2]).toContain('cloudflare_token_changed');
  });

  it.each([
    ['token_refused', { status: () => 401 }],
    ['token_refused', { status: () => 400 }],
    ['cloudflare_unreachable', { status: () => 500 }],
    ['token_incomplete', { status: (path: string) => (path === '/zones' ? 200 : 403) }],
    ['token_without_domains', { zones: [] }],
  ])('%s: não guarda, e o anterior continua', async (code, changes) => {
    fakeCloudflare();
    await save();
    const before = await env.DB.prepare('SELECT value FROM settings').first('value');
    vi.restoreAllMocks();
    fakeCloudflare(changes);
    const refused = await save('outro_token_de_teste-0123456789');
    expect([refused.status, await errorCode(refused)]).toEqual([422, code]);
    expect(await env.DB.prepare('SELECT value FROM settings').first('value')).toBe(before);
  });

  it('não aceita o que não cabe em um cabeçalho', async () => {
    const requests = fakeCloudflare();
    expect((await save(`${TOKEN}\r\nX: y`)).status).toBe(400);
    expect(requests).toEqual([]);
  });

  it('remover apaga, e só registra se havia um', async () => {
    fakeCloudflare();
    await save();
    for (let time = 0; time < 2; time += 1) {
      expect((await call('DELETE', '/api/cloudflare-token', { cookie: owner })).status).toBe(204);
    }
    expect((await list()).token).toBe('missing');
    const page = await call('GET', '/api/activities', { cookie: owner });
    const { activities } = activityPageSchema.parse(await page.json());
    expect(
      activities.filter(({ event }) => event.kind === 'cloudflare_token_changed'),
    ).toHaveLength(2);
  });
});

describe('lista de domínios', () => {
  it('sem token, mostra só os que têm endereço, e não chama o Cloudflare', async () => {
    const requests = fakeCloudflare();
    expect(await list()).toEqual({
      token: 'missing',
      domains: [{ domain: 'example.com', status: 'out_of_reach', addresses: 2 }],
    });
    expect(requests).toEqual([]);
  });

  it('junta os do token, em todas as páginas, com os que ele não alcança', async () => {
    fakeCloudflare();
    await save();
    vi.restoreAllMocks();
    await run("INSERT INTO addresses VALUES ('a@mail.example.net', 'm1'), ('a@example.org', 'm1')");
    const others = Array.from({ length: 60 }, (_, index) => ({
      id: ZONE,
      name: `d${index.toString().padStart(2, '0')}.example`,
      status: 'pending',
    }));
    fakeCloudflare({ zones: [...others, { id: ZONE, name: 'example.net', status: 'active' }] });
    const { token, domains } = await list();
    expect([token, domains.length]).toEqual(['active', 63]);
    expect(domains.slice(0, 4)).toEqual([
      { domain: 'example.com', status: 'out_of_reach', addresses: 2 },
      { domain: 'example.net', status: 'active', addresses: 1 },
      { domain: 'example.org', status: 'out_of_reach', addresses: 1 },
      { domain: 'd00.example', status: 'inactive', addresses: 0 },
    ]);
  });

  it('diz quando o token deixou de valer, não abre ou o Cloudflare não respondeu', async () => {
    fakeCloudflare();
    await save();
    for (const [status, token] of [
      [401, 'refused'],
      [503, 'unreachable'],
    ] as const) {
      vi.restoreAllMocks();
      fakeCloudflare({ status: () => status });
      expect((await list()).token).toBe(token);
    }
    vi.spyOn(console, 'error').mockReturnValue();
    await run("UPDATE settings SET value = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'");
    expect((await list()).token).toBe('unreadable');
  });
});

describe('diagnóstico', () => {
  it('tudo certo, e só com leituras', async () => {
    const diagnosis = await diagnose({
      rules: [
        rule('Ana@example.com', 'worker', 'andoriko'),
        rule('oi@example.com', 'worker', 'andoriko'),
        rule(null, 'drop', undefined, false),
      ],
    });
    expect(diagnosis).toEqual({
      domain: 'example.com',
      isActive: true,
      routing: 'ready',
      subaddressing: true,
      catchAll: { kind: 'none' },
      rules: 2,
      addresses: ['ana@example.com', 'oi@example.com'].map((address) => ({
        address,
        route: { kind: 'andoriko' },
        isCatchAll: false,
      })),
      unknownAddresses: [],
      hosts: [
        {
          host: 'example.com',
          receives: true,
          provider: 'cloudflare',
          canSend: true,
          dmarc: 'reject',
        },
      ],
    });
    const requests = fakeCloudflare();
    await call('GET', PATH, { cookie: owner });
    expect(requests.every(({ method }) => method === 'GET')).toBe(true);
    const toDns = requests.filter(({ path }) => path === '/dns-query');
    expect(toDns.length).toBeGreaterThan(0);
    expect(toDns.every(({ authorization }) => authorization === null)).toBe(true);
  });

  it('aponta o que desvia as mensagens e o que não existe aqui', async () => {
    const { addresses, catchAll, unknownAddresses, rules } = await diagnose({
      rules: [
        rule('ana@example.com', 'forward', 'fora@example.org'),
        rule('oi@example.com', 'worker', 'andoriko', false),
        rule('sumiu@example.com', 'worker', 'andoriko'),
        rule(null, 'worker', 'outro'),
      ],
    });
    const other = { kind: 'worker', name: 'outro' };
    expect(addresses).toEqual([
      {
        address: 'ana@example.com',
        route: { kind: 'forward', name: 'fora@example.org' },
        isCatchAll: false,
      },
      { address: 'oi@example.com', route: other, isCatchAll: true },
    ]);
    expect(catchAll).toEqual(other);
    expect(unknownAddresses).toEqual(['sumiu@example.com']);
    expect(rules).toBe(3);
  });

  it('subdomínio não usa o catch-all, e herda o DMARC', async () => {
    await run("INSERT INTO addresses VALUES ('a@mail.example.com', 'm1')");
    const { addresses, hosts } = await diagnose({ rules: [rule(null, 'worker', 'andoriko')] });
    expect(addresses.map(({ route, isCatchAll }) => [route.kind, isCatchAll])).toEqual([
      ['none', false],
      ['andoriko', true],
      ['andoriko', true],
    ]);
    expect(hosts[1]).toEqual({
      host: 'mail.example.com',
      receives: false,
      provider: 'cloudflare',
      canSend: false,
      dmarc: 'quarantine',
    });
  });

  it('recebimento desligado ou quebrado, outro servidor de e-mail e outro provedor', async () => {
    await run(
      `INSERT INTO send_providers VALUES ('example.com', '{"kind":"resend"}', 'cifrada', 1)`,
    );
    const off = await diagnose({
      routing: { enabled: false, status: 'unconfigured' },
      dns: { 'MX example.com': [MX, '20 mail.example.org.'] },
    });
    expect([off.routing, off.subaddressing]).toEqual(['disabled', false]);
    expect(off.hosts[0]).toMatchObject({
      receives: false,
      provider: 'resend',
      canSend: null,
      dmarc: 'missing',
    });
    const broken = await diagnose({ routing: { enabled: true, status: 'misconfigured' } });
    expect(broken.routing).toBe('misconfigured');
  });

  it('uma falha nunca vira diagnóstico', async () => {
    fakeCloudflare();
    await save();
    for (const [status, code] of [
      [403, 'token_incomplete'],
      [500, 'cloudflare_unreachable'],
    ] as const) {
      vi.restoreAllMocks();
      fakeCloudflare({ status: (path) => (path.endsWith('/rules') ? status : 200) });
      const response = await call('GET', PATH, { cookie: owner });
      expect([response.status, await errorCode(response)]).toEqual([422, code]);
    }
    vi.restoreAllMocks();
    fakeCloudflare();
    const path = '/api/domains/example.org';
    expect((await call('GET', path, { cookie: owner })).status).toBe(404);
  });
});
