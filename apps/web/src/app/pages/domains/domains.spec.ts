import { TestBed } from '@angular/core/testing';
import type { DomainDiagnosis, DomainList } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { openApp, SIGNED_IN } from '../../../testing/open-app';
import { ptBr } from '../../i18n/pt-br';
import { describeDiagnosis } from './describe-diagnosis';
import { TOKEN_LINK } from './token-link';

const TOKEN = 'token_de_teste-0123456789abcdef';
const OK = { status: 204, statusText: 'No Content' };
const LIST: DomainList = {
  token: 'active',
  domains: [
    { domain: 'example.com', status: 'active', addresses: 2 },
    { domain: 'example.org', status: 'out_of_reach', addresses: 1 },
  ],
};
const GOOD: DomainDiagnosis = {
  domain: 'example.com',
  isActive: true,
  routing: 'ready',
  subaddressing: true,
  catchAll: { kind: 'none' },
  rules: 1,
  addresses: [{ address: 'ana@example.com', route: { kind: 'andoriko' }, isCatchAll: false }],
  unknownAddresses: [],
  hosts: [
    { host: 'example.com', receives: true, provider: 'cloudflare', canSend: true, dmarc: 'reject' },
  ],
};

async function open(path: string, url: string, body: object) {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl(path);
  await vi.waitFor(() => {
    app.http.expectOne(url).flush(body);
  });
  await app.settle();
  return app;
}
const openList = (list: DomainList) => open('/settings/domains', '/api/domains', list);

const attention = (changes: Partial<DomainDiagnosis>) =>
  describeDiagnosis({ ...GOOD, ...changes }, ptBr)
    .filter(({ level }) => level === 'problem' || level === 'warning')
    .map(({ level, title, detail }) => [level, title, detail]);

describe('Domains', () => {
  it('sem token, leva a criar um com as permissões certas e o guarda', async () => {
    const app = await openList({ token: 'missing', domains: [] });
    const link = app.element.querySelector<HTMLAnchorElement>('app-token-form a');
    expect(link?.href).toContain('https://dash.cloudflare.com/?to=/:account/api-tokens&');
    expect(link?.rel).toContain('noopener');
    app.type('app-token-form input', ` ${TOKEN} `);
    app.submit();
    const { request } = app.http.expectOne('/api/cloudflare-token');
    expect([request.method, (request.body as { token: string }).token.trim()]).toEqual([
      'PUT',
      TOKEN,
    ]);
  });

  it('o link pede só permissões por domínio, sem a de envio', () => {
    const keys = new URL(TOKEN_LINK).searchParams.get('permissionGroupKeys') ?? '';
    const permissions = JSON.parse(keys) as { key: string; type: string }[];
    expect(permissions.map(({ type }) => type)).toEqual(['read', 'edit', 'edit']);
    expect(permissions.every(({ key }) => /^[\da-f]{32}$/.test(key))).toBe(true);
  });

  it('com token, some o campo; remover pede confirmação e recarrega', async () => {
    const app = await openList(LIST);
    expect(app.element.querySelector('app-token-form input')).toBeNull();
    expect(app.element.textContent).toContain('Fora do alcance do token');
    const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);
    app.click('Remover token');
    await app.settle();
    app.http.expectNone('/api/cloudflare-token');
    confirm.mockResolvedValue(true);
    app.click('Remover token');
    const request = await vi.waitFor(() =>
      app.http.expectOne({ method: 'DELETE', url: '/api/cloudflare-token' }),
    );
    request.flush(null, OK);
    await vi.waitFor(() => {
      app.http.expectOne('/api/domains').flush({ token: 'missing', domains: [] });
    });
  });

  it('se o Cloudflare não respondeu, não pede outro token', async () => {
    const app = await openList({ ...LIST, token: 'unreachable' });
    expect(app.element.querySelector('app-token-form input')).toBeNull();
    expect(app.element.textContent).toContain('não respondeu');
  });
});

describe('DomainCheck', () => {
  it('mostra o que precisa de atenção primeiro e confere de novo', async () => {
    const url = '/api/domains/example.com';
    const app = await open('/settings/domains/example.com', url, {
      ...GOOD,
      addresses: [
        ...GOOD.addresses,
        { address: 'oi@example.com', route: { kind: 'worker', name: 'outro' }, isCatchAll: true },
      ],
    });
    const rows = app.element.querySelectorAll('app-domain-check shy-list-item');
    expect(rows[0]?.textContent).toContain('oi@example.com');
    expect(rows[0]?.textContent).toContain('Problema');
    app.click('Conferir de novo');
    await vi.waitFor(() => {
      app.http.expectOne(url).flush(GOOD);
    });
    await app.settle();
    expect(app.element.textContent).toContain('Tudo certo');
  });

  it('explica por que não conferiu', async () => {
    const app = await openApp('/settings/appearance', SIGNED_IN);
    void app.router.navigateByUrl('/settings/domains/example.com');
    await vi.waitFor(() => {
      app.http
        .expectOne('/api/domains/example.com')
        .flush(
          { error: { code: 'token_incomplete', message: 'x' } },
          { status: 422, statusText: 'Unprocessable' },
        );
    });
    await app.settle();
    expect(app.element.textContent).toContain('Falta uma permissão');
  });
});

describe('describeDiagnosis', () => {
  it('nada a apontar quando está tudo certo', () => {
    expect(attention({})).toEqual([]);
  });

  it('diz para onde vai o que é desviado', () => {
    const [found] = attention({
      addresses: [
        {
          address: 'ana@example.com',
          route: { kind: 'forward', name: 'fora@example.org' },
          isCatchAll: false,
        },
      ],
    });
    expect(found?.[0]).toBe('problem');
    expect(found?.[2]).toContain('fora@example.org');
  });

  it('o envio por outro provedor não é um problema', () => {
    const [host] = GOOD.hosts;
    if (host === undefined) throw new Error();
    expect(attention({ hosts: [{ ...host, provider: 'resend', canSend: null }] })).toEqual([]);
    expect(attention({ hosts: [{ ...host, canSend: false, dmarc: 'none' }] })).toHaveLength(2);
  });

  it('avisa antes de acabarem as regras', () => {
    expect(attention({ rules: 179 })).toEqual([]);
    expect(attention({ rules: 180 })).toHaveLength(1);
  });
});
