import {
  activityPageSchema,
  addressAddedSchema,
  domainDiagnosisSchema,
  domainListSchema,
  receivingPlanSchema,
  type DomainDiagnosis,
  type MailRoute,
} from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, resetDatabase, SETUP } from '../../../test/api';

const TOKEN = 'token_de_teste-0123456789abcdef';
const ZONE = '0123456789abcdef0123456789abcdef';
const PATH = '/api/domains/example.com';
const run = (sql: string) => env.DB.prepare(sql).run();

const RULE = 'fedcba9876543210fedcba9876543210';
const rule = (value: string | null, action: string, target?: string, enabled = true) => ({
  id: RULE,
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

const SPF = '"v=spf1 include:_spf.mx.cloudflare.net ~all"';
/** No formato lido de uma conta real. */
const required = (host: string) => [
  { type: 'MX', name: host, content: 'route1.mx.cloudflare.net.', priority: 91, ttl: 1 },
  { type: 'MX', name: host, content: 'route2.mx.cloudflare.net.', priority: 3, ttl: 1 },
  { type: 'TXT', name: `cf2024-1._domainkey.${host}`, content: '"v=DKIM1; p=MIIB"', ttl: 1 },
  { type: 'TXT', name: host, content: SPF, ttl: 1 },
];

/** O Cloudflare e o DNS, com o que cada teste muda. */
function fakeCloudflare(
  changes: {
    zones?: { id: string; name: string; status: string }[];
    routing?: object;
    rules?: object[];
    required?: object;
    /** Resposta das mudanças. */
    change?: () => number;
    dns?: Record<string, string[]>;
    status?: (path: string) => number;
  } = {},
) {
  const { zones = [{ id: ZONE, name: 'example.com', status: 'active' }] } = changes;
  const { routing = { enabled: true, status: 'ready', support_subaddress: true } } = changes;
  const { rules = [], dns = READY_DNS, status = () => 200, change = () => 200 } = changes;
  const requests: { method: string; path: string; authorization: string | null; body: unknown }[] =
    [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const authorization = request.headers.get('Authorization');
    const body = typeof init?.body === 'string' ? init.body : undefined;
    requests.push({ method: request.method, path: url.pathname, authorization, body });
    if (url.hostname === 'cloudflare-dns.com') {
      const type = url.searchParams.get('type') ?? '';
      const data = dns[`${type} ${url.searchParams.get('name') ?? ''}`];
      const code = type === 'MX' ? 15 : 16;
      const Answer = data?.map((item) => ({ type: code, data: item }));
      return Promise.resolve(Response.json({ Status: data ? 0 : 3, Answer }));
    }
    const path = url.pathname.replace('/client/v4', '');
    if (status(path) !== 200) return Promise.resolve(new Response('{}', { status: status(path) }));
    // Como na conta real: o nome do próprio domínio é recusado.
    if (path.endsWith('/email/routing/dns') && body === '{"name":"example.com"}') {
      return Promise.resolve(Response.json({ errors: [{ code: 2007 }] }, { status: 422 }));
    }
    if (request.method !== 'GET') {
      return Promise.resolve(Response.json({ result: null }, { status: change() }));
    }
    if (path.endsWith('/email/routing')) return Promise.resolve(Response.json({ result: routing }));
    if (path.endsWith('/email/routing/dns')) {
      const host = url.searchParams.get('subdomain') ?? 'example.com';
      return Promise.resolve(Response.json({ result: changes.required ?? required(host) }));
    }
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

describe('ligar o recebimento', () => {
  const RECEIVING = `${PATH}/receiving`;
  const OFF = { routing: { enabled: false, status: 'unconfigured' }, dns: {} };
  const reset = (changes: Parameters<typeof fakeCloudflare>[0]) => {
    vi.restoreAllMocks();
    return fakeCloudflare(changes);
  };
  async function preview(host = 'example.com') {
    const response = await call('GET', `${RECEIVING}?host=${host}`, { cookie: owner });
    expect(response.status).toBe(200);
    return receivingPlanSchema.parse(await response.json());
  }
  const connect = (version: string, host = 'example.com') =>
    call('POST', RECEIVING, { cookie: owner, body: { host, version } });
  const changesIn = (requests: ReturnType<typeof fakeCloudflare>) =>
    requests.filter(({ method }) => method !== 'GET').map(({ path, body }) => [path, body]);
  async function recorded() {
    const page = await call('GET', '/api/activities', { cookie: owner });
    const { activities } = activityPageSchema.parse(await page.json());
    return activities.filter(({ event }) => event.kind === 'receiving_requested').length;
  }

  beforeEach(async () => {
    fakeCloudflare();
    await save();
  });

  it('a prévia mostra cada registro e não muda nada', async () => {
    const requests = reset({ ...OFF, dns: { 'MX example.com': [MX] } });
    const plan = await preview();
    expect([plan.isReady, plan.blockers]).toEqual([false, []]);
    expect(plan.records).toEqual([
      {
        type: 'MX',
        name: 'example.com',
        content: 'route1.mx.cloudflare.net',
        priority: 91,
        exists: true,
      },
      {
        type: 'MX',
        name: 'example.com',
        content: 'route2.mx.cloudflare.net',
        priority: 3,
        exists: false,
      },
      {
        type: 'TXT',
        name: 'cf2024-1._domainkey.example.com',
        content: 'v=DKIM1; p=MIIB',
        priority: null,
        exists: false,
      },
      {
        type: 'TXT',
        name: 'example.com',
        content: 'v=spf1 include:_spf.mx.cloudflare.net ~all',
        priority: null,
        exists: false,
      },
    ]);
    expect(changesIn(requests)).toEqual([]);
    expect(await recorded()).toBe(0);
  });

  it('faz o que foi mostrado e registra', async () => {
    const requests = reset(OFF);
    const { version } = await preview();
    expect((await connect(version)).status).toBe(204);
    expect(changesIn(requests)).toEqual([[`/client/v4/zones/${ZONE}/email/routing/dns`, '{}']]);
    expect(await recorded()).toBe(1);
  });

  it('não muda nada se a prévia ficou velha', async () => {
    reset(OFF);
    const { version } = await preview();
    const requests = reset({ ...OFF, dns: { 'MX example.com': ['5 mail.example.org.'] } });
    const refused = await connect(version);
    expect([refused.status, await errorCode(refused)]).toEqual([409, 'preview_outdated']);
    expect(changesIn(requests)).toEqual([]);
    expect(await recorded()).toBe(0);
  });

  it.each([
    [409, 'change_rejected'],
    [403, 'token_incomplete'],
    [429, 'cloudflare_unreachable'],
    [500, 'cloudflare_unreachable'],
  ])('depois de um %s, repetir continua de onde parou', async (status, code) => {
    reset({ ...OFF, change: () => status });
    const { version } = await preview();
    const failed = await connect(version);
    expect([failed.status, await errorCode(failed)]).toEqual([422, code]);

    // Parte já foi criada: a prévia mostra só o que falta.
    const requests = reset({
      routing: { enabled: true, status: 'misconfigured' },
      dns: { 'MX example.com': [MX, '3 route2.mx.cloudflare.net.'] },
    });
    const rest = await preview();
    expect(rest.records.map(({ exists }) => exists)).toEqual([true, true, false, false]);
    expect((await connect(rest.version)).status).toBe(204);
    expect(changesIn(requests)).toHaveLength(1);
  });

  it('se já recebe, repetir não muda nada, mesmo com o DNS público atrasado', async () => {
    const requests = reset({ dns: {} });
    const { isReady, records } = await preview();
    expect([isReady, records.every(({ exists }) => exists)]).toEqual([true, true]);
    expect((await connect('prévia antiga')).status).toBe(204);
    expect(changesIn(requests)).toEqual([]);
  });

  it('registros destravados continuam valendo', async () => {
    reset({ routing: { enabled: true, status: 'unlocked' } });
    expect((await preview()).isReady).toBe(true);
    const response = await call('GET', PATH, { cookie: owner });
    expect(domainDiagnosisSchema.parse(await response.json()).routing).toBe('ready');
  });

  it('para diante do que o token não resolve', async () => {
    const google = 'v=spf1 include:_spf.google.com ~all';
    const requests = reset({
      ...OFF,
      zones: [{ id: ZONE, name: 'example.com', status: 'pending' }],
      dns: {
        'MX example.com': ['5 b.example.org.', '1 A.example.org.'],
        'TXT example.com': ['"outro texto"', `"${google}"`],
      },
    });
    const { blockers, version } = await preview();
    expect(blockers).toEqual([
      { kind: 'inactive' },
      { kind: 'other_servers', servers: ['a.example.org', 'b.example.org'] },
      { kind: 'other_spf', record: google },
    ]);
    expect((await connect(version)).status).toBe(409);
    expect(changesIn(requests)).toEqual([]);
  });

  it('um SPF que já inclui o Cloudflare serve', async () => {
    const both = 'v=spf1 include:_spf.google.com include:_spf.mx.cloudflare.net ~all';
    reset({ ...OFF, dns: { 'TXT example.com': [`"${both}"`] } });
    const { blockers, records } = await preview();
    expect([blockers, records.at(-1)?.exists]).toEqual([[], true]);
  });

  it('subdomínio com endereço, depois do domínio', async () => {
    const host = 'mail.example.com';
    const path = `${RECEIVING}?host=${host}`;
    expect((await call('GET', path, { cookie: owner })).status).toBe(404);
    expect((await connect('x', host)).status).toBe(404);
    await run(`INSERT INTO addresses VALUES ('a@${host}', 'm1')`);

    const [first, ...others] = required(host);
    const partial = {
      records: [first, ...others],
      errors: others.map((missing) => ({ code: 'mx.missing', missing })),
    };
    reset({ ...OFF, required: partial });
    expect((await preview(host)).blockers).toEqual([{ kind: 'domain_first' }]);

    const requests = reset({ dns: {}, required: partial });
    const plan = await preview(host);
    expect(plan.records.map(({ exists }) => exists)).toEqual([true, false, false, false]);
    expect((await connect(plan.version, host)).status).toBe(204);
    expect(changesIn(requests).map(([, body]) => body)).toEqual([`{"name":"${host}"}`]);
  });

  it('só o dono, com a identidade confirmada, e em um domínio válido', async () => {
    const requests = reset(OFF);
    const { version } = await preview();
    const bad = await call('GET', `${RECEIVING}?host=x%20y`, { cookie: owner });
    expect(bad.status).toBe(400);
    await run('UPDATE sessions SET verified_at = 0');
    expect(await errorCode(await connect(version))).toBe('confirmation_required');
    await run("UPDATE users SET role = 'admin'");
    expect(await errorCode(await connect(version))).toBe('role_required');
    expect((await call('GET', RECEIVING, { cookie: owner })).status).toBe(403);
    expect(changesIn(requests)).toEqual([]);
  });
});

describe('regras e etiquetas', () => {
  const RULES = `/client/v4/zones/${ZONE}/email/routing/rules`;
  const OTHER: MailRoute = { kind: 'worker', name: 'outro' };
  const reset = (changes: Parameters<typeof fakeCloudflare>[0]) => {
    vi.restoreAllMocks();
    return fakeCloudflare(changes);
  };
  const changesIn = (requests: ReturnType<typeof fakeCloudflare>) =>
    requests
      .filter(({ method }) => method !== 'GET')
      .map(({ method, path, body }) => [method, path, JSON.parse(String(body)) as unknown]);
  const route = (address: string | null, from: MailRoute, domain = 'example.com') =>
    call('POST', `/api/domains/${domain}/route`, { cookie: owner, body: { address, from } });
  const setTags = (isOn: boolean) =>
    call('PUT', `${PATH}/subaddressing`, { cookie: owner, body: { isOn } });
  async function recorded() {
    const page = await call('GET', '/api/activities', { cookie: owner });
    const { activities } = activityPageSchema.parse(await page.json());
    return activities.map(({ event }) => event).filter(({ kind }) => kind.endsWith('_requested'));
  }
  const toAndoriko = (address: string) => ({
    name: `Andoriko: ${address}`,
    priority: 0,
    matchers: [{ type: 'literal', field: 'to', value: address }],
    enabled: true,
    actions: [{ type: 'worker', value: ['andoriko'] }],
  });

  beforeEach(async () => {
    fakeCloudflare();
    await save();
  });

  it('cria a regra de um endereço que não ia a lugar nenhum', async () => {
    const requests = reset({});
    expect((await route('ana@example.com', { kind: 'none' })).status).toBe(204);
    expect(changesIn(requests)).toEqual([['POST', RULES, toAndoriko('ana@example.com')]]);
    expect(await recorded()).toEqual([
      { kind: 'address_route_requested', address: 'ana@example.com', from: { kind: 'none' } },
    ]);
  });

  it('troca a regra de outro sistema só se ela ainda é a que a pessoa viu', async () => {
    const requests = reset({ rules: [rule('Ana@example.com', 'worker', 'outro')] });
    for (const seen of [{ kind: 'none' }, { kind: 'worker', name: 'x' }] as const) {
      const refused = await route('ana@example.com', seen);
      expect([refused.status, await errorCode(refused)]).toEqual([409, 'preview_outdated']);
    }
    expect(changesIn(requests)).toEqual([]);
    expect(await recorded()).toEqual([]);
    expect((await route('ana@example.com', OTHER)).status).toBe(204);
    expect(changesIn(requests)).toEqual([
      ['PUT', `${RULES}/${RULE}`, toAndoriko('ana@example.com')],
    ]);
    expect(await recorded()).toEqual([
      { kind: 'address_route_requested', address: 'ana@example.com', from: OTHER },
    ]);
  });

  it('religa a regra desligada, em vez de criar outra', async () => {
    const requests = reset({ rules: [rule('ana@example.com', 'worker', 'andoriko', false)] });
    expect((await route('ana@example.com', { kind: 'none' })).status).toBe(204);
    expect(changesIn(requests).map(([method]) => method)).toEqual(['PUT']);
  });

  it('muda a regra geral, e repetir não faz nada', async () => {
    const requests = reset({ rules: [rule(null, 'worker', 'outro')] });
    expect((await route(null, { kind: 'none' })).status).toBe(409);
    expect((await route(null, OTHER)).status).toBe(204);
    expect(changesIn(requests)).toEqual([
      [
        'PUT',
        `${RULES}/catch_all`,
        {
          name: 'Andoriko',
          matchers: [{ type: 'all' }],
          enabled: true,
          actions: [{ type: 'worker', value: ['andoriko'] }],
        },
      ],
    ]);
    const again = reset({ rules: [rule(null, 'worker', 'andoriko')] });
    expect((await route(null, OTHER)).status).toBe(204);
    expect((await route('ana@example.com', OTHER)).status).toBe(204);
    expect(changesIn(again)).toEqual([]);
    expect(await recorded()).toEqual([
      { kind: 'catch_all_requested', domain: 'example.com', from: OTHER },
    ]);
  });

  it('não cria regra para endereço que não é de uma caixa aberta deste domínio', async () => {
    const requests = reset({});
    for (const address of ['sumiu@example.com', 'x@example.com', 'ana@example.org']) {
      expect((await route(address, { kind: 'none' })).status).toBe(404);
    }
    expect((await route('ana@example.com', { kind: 'none' }, 'example.org')).status).toBe(404);
    expect(changesIn(requests)).toEqual([]);
  });

  it('liga e desliga as etiquetas, só quando muda', async () => {
    const requests = reset({ routing: { enabled: true, status: 'ready' } });
    expect((await setTags(false)).status).toBe(204);
    expect((await setTags(true)).status).toBe(204);
    const path = `/client/v4/zones/${ZONE}/email/routing`;
    expect(changesIn(requests)).toEqual([['PATCH', path, { support_subaddress: true }]]);
    expect(await recorded()).toEqual([
      { kind: 'subaddressing_requested', domain: 'example.com', isOn: true },
    ]);
  });

  it('exige a identidade confirmada', async () => {
    const requests = reset({});
    await run('UPDATE sessions SET verified_at = 0');
    expect(await errorCode(await route(null, { kind: 'none' }))).toBe('confirmation_required');
    expect(await errorCode(await setTags(false))).toBe('confirmation_required');
    await run("UPDATE users SET role = 'admin'");
    expect(await errorCode(await route(null, { kind: 'none' }))).toBe('role_required');
    expect(changesIn(requests)).toEqual([]);
  });

  describe('endereço novo em uma caixa', () => {
    const MAILBOX = '019b4d5e-0001-7000-8000-000000000001';
    async function add(address = 'novo@example.com') {
      const path = `/api/managed-mailboxes/${MAILBOX}/addresses`;
      const response = await call('POST', path, { cookie: owner, body: { address } });
      expect(response.status).toBe(200);
      return addressAddedSchema.parse(await response.json()).route;
    }
    beforeEach(async () => {
      await run(`INSERT INTO mailboxes (id, name, created_at) VALUES ('${MAILBOX}', 'Nova', 1)`);
    });

    it('já passa a receber, mesmo incluído por um admin', async () => {
      await run("UPDATE users SET role = 'admin'");
      const requests = reset({ rules: [rule(null, 'drop', undefined, false)] });
      expect(await add()).toBe('ready');
      expect(changesIn(requests)).toEqual([['POST', RULES, toAndoriko('novo@example.com')]]);
    });

    it('avisa se o domínio ainda não recebe', async () => {
      const requests = reset({ routing: { enabled: false, status: 'unconfigured' } });
      expect(await add()).toBe('receiving_off');
      expect(changesIn(requests)).toHaveLength(1);
    });

    it.each([
      ['regra de outro sistema', [rule('novo@example.com', 'worker', 'outro')]],
      ['regra desligada de outro sistema', [rule('novo@example.com', 'forward', 'a@b.c', false)]],
      ['regra geral de outro sistema', [rule(null, 'worker', 'outro')]],
      ['regra geral que descarta', [rule(null, 'drop')]],
    ])('%s: inclui, mas não desvia nada', async (_, rules) => {
      const requests = reset({ rules });
      expect(await add()).toBe('elsewhere');
      expect(changesIn(requests)).toEqual([]);
    });

    it('com a regra geral no Andoriko, não gasta uma regra', async () => {
      const requests = reset({ rules: [rule(null, 'worker', 'andoriko')] });
      expect(await add()).toBe('ready');
      expect(changesIn(requests)).toEqual([]);
    });

    it('uma falha no Cloudflare não desfaz a inclusão', async () => {
      reset({ change: () => 500 });
      expect(await add()).toBe('unknown');
      reset({ status: () => 401 });
      expect(await add('outro@example.com')).toBe('unknown');
      reset({});
      expect(await add('a@example.net')).toBe('unknown');
      const count = "SELECT COUNT(*) AS n FROM addresses WHERE mailbox_id = '" + MAILBOX + "'";
      expect(await env.DB.prepare(count).first('n')).toBe(3);
    });
  });
});
