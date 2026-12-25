import { openApp } from '../../../testing/open-app';

const ID = '019b4d5e-0004-7000-8000-000000000001';
const TOKEN = 'a'.repeat(43);

async function openLink() {
  location.hash = TOKEN;
  const app = await openApp(`/file/${ID}`, { status: 'signed_out' });
  return { app, request: app.http.expectOne(`/api/shared-files/${ID}`) };
}

describe('SharedFilePage', () => {
  afterEach(() => {
    location.hash = '';
  });

  it('mostra o arquivo a quem não tem conta, e baixa com o token no formulário', async () => {
    const { app, request } = await openLink();
    expect(request.request.body).toEqual({ token: TOKEN });
    request.flush({ fileName: 'vídeo.mov', size: 50 * 1024 * 1024, expiresAt: Date.now() });
    await app.settle();
    expect(app.element.textContent).toContain('vídeo.mov');
    expect(app.element.textContent).toContain('50 MB');
    const form = app.element.querySelector('form');
    expect(form?.method).toBe('post');
    expect(form?.getAttribute('action')).toBe(`/api/shared-files/${ID}/download`);
    expect(form?.querySelector('input')?.value).toBe(TOKEN);
  });

  it('diz que o link venceu, sem oferecer nova tentativa', async () => {
    const { app, request } = await openLink();
    request.flush(
      { error: { code: 'not_found', message: 'x' } },
      { status: 404, statusText: 'Não encontrado' },
    );
    await app.settle();
    expect(app.element.textContent).toContain('Link vencido');
    expect(app.element.querySelector('app-shared-file button')).toBeNull();
  });

  it('sem conexão, deixa tentar de novo', async () => {
    const { app, request } = await openLink();
    request.error(new ProgressEvent('error'));
    await app.settle();
    app.click('Tentar novamente');
    app.http.expectOne(`/api/shared-files/${ID}`);
  });
});
