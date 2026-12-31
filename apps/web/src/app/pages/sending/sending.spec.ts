import type { SendingDomain } from '@andoriko/contracts';

import { openApp, SIGNED_IN } from '../../../testing/open-app';

const URL = '/api/sending-domains/example.com';
const SMTP: SendingDomain = {
  domain: 'example.com',
  provider: { kind: 'smtp', host: 'smtp.example.org', port: 587, username: 'ana' },
};

async function open(domains: SendingDomain[]) {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/sending');
  await vi.waitFor(() => {
    app.http.expectOne('/api/sending-domains').flush({ domains });
  });
  await app.settle();
  const choose = async (name: string) => {
    const item = [...app.element.querySelectorAll('shy-segmented-item')].find(
      ({ textContent }) => textContent.trim() === name,
    );
    item?.querySelector('input')?.click();
    await app.settle();
  };
  return { ...app, choose };
}

const OK = { status: 204, statusText: 'No Content' };

describe('Sending', () => {
  it('sem domínio, explica o motivo', async () => {
    const { element } = await open([]);
    expect(element.textContent).toContain('Nenhum domínio para configurar');
  });

  it('salva a chave do Resend, e ela some da tela', async () => {
    const app = await open([{ domain: 'example.com', provider: { kind: 'cloudflare' } }]);
    expect(app.element.querySelector('input[type="password"]')).toBeNull();
    await app.choose('Resend');
    app.type('input[type="password"]', ' re_123 ');
    app.submit();
    const { request } = app.http.expectOne(URL);
    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({ kind: 'resend', credential: 're_123' });
  });

  it('salva a região e a chave do Amazon SES', async () => {
    const app = await open([{ domain: 'example.com', provider: { kind: 'cloudflare' } }]);
    await app.choose('Amazon SES');
    app.submit();
    await app.settle();
    app.http.expectNone(URL);
    expect(app.element.textContent).toContain('Digite o código da região');
    app.type('input[placeholder="us-east-1"]', ' SA-East-1 ');
    app.type('input[placeholder="AKIA…"]', 'AKIAIOSFODNN7EXAMPLE');
    app.type('input[type="password"]', 'segredo');
    app.submit();
    expect(app.http.expectOne(URL).request.body).toEqual({
      kind: 'ses',
      region: 'sa-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      credential: 'segredo',
    });
  });

  it('mostra a região e a chave guardadas', async () => {
    const provider = { kind: 'ses', region: 'sa-east-1', accessKeyId: 'AKIAIOSFODNN7EXAMPLE' };
    const app = await open([{ domain: 'example.com', provider } as SendingDomain]);
    const values = [...app.element.querySelectorAll<HTMLInputElement>('input[shyInput]')].map(
      ({ value }) => value,
    );
    expect(values).toEqual(['sa-east-1', 'AKIAIOSFODNN7EXAMPLE', '']);
  });

  it('avisa que salvou e limpa a senha', async () => {
    const app = await open([SMTP]);
    app.type('input[type="password"]', 'segredo');
    app.submit();
    const pending = app.http.expectOne(URL);
    expect(pending.request.body).toEqual({ ...SMTP.provider, credential: 'segredo' });
    pending.flush(null, OK);
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.textContent).toContain('Provedor salvo.');
    });
    expect(app.element.querySelector<HTMLInputElement>('input[type="password"]')?.value).toBe('');
  });

  it('não envia sem a senha, mesmo que haja uma guardada', async () => {
    const app = await open([SMTP]);
    expect(app.element.textContent).toContain('A que está guardada não aparece');
    app.submit();
    await app.settle();
    app.http.expectNone(URL);
    expect(app.element.textContent).toContain('Digite a chave ou a senha.');
  });

  it('a senha de um provedor não vai para o outro', async () => {
    const app = await open([SMTP]);
    app.type('input[type="password"]', 'segredo');
    await app.choose('Resend');
    app.submit();
    await app.settle();
    app.http.expectNone(URL);
  });

  it.each([
    ['credential_refused', 'recusou a chave ou a senha'],
    ['provider_unreachable', 'não respondeu como esperado'],
  ])('mostra %s', async (code, text) => {
    const app = await open([SMTP]);
    app.type('input[type="password"]', 'segredo');
    app.submit();
    app.http
      .expectOne(URL)
      .flush({ error: { code, message: 'x' } }, { status: 422, statusText: 'Erro' });
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.querySelector('[role="alert"]')?.textContent).toContain(text);
    });
  });

  it('volta para o Cloudflare sem pedir nada', async () => {
    const app = await open([SMTP]);
    await app.choose('Cloudflare');
    app.submit();
    expect(app.http.expectOne(URL).request.body).toEqual({ kind: 'cloudflare' });
  });
});
