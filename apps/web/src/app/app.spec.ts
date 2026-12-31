import { TestBed } from '@angular/core/testing';

import { openApp, SIGNED_IN, USER } from '../testing/open-app';

const open = async (url: string) => (await openApp(url, SIGNED_IN)).element;

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each([
    ['/', 'Caixa de entrada'],
    ['/trash', 'Lixeira'],
    ['/settings/installation', 'Estado da instalação'],
    ['/settings/appearance', 'Aparência e idioma'],
    ['/nada', 'Página não encontrada'],
  ])('abre %s com título próprio', async (url, title) => {
    const element = await open(url);
    expect(document.title).toBe(`${title} · Andoriko`);
    expect(element.querySelector('main')?.textContent).toContain(title);
  });

  it('marca a página atual no menu', async () => {
    const element = await open('/settings/appearance');
    const current = element.querySelectorAll('nav [aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toContain('Aparência e idioma');
  });

  it.each([
    [
      'owner',
      ['Domínios', 'Envio', 'Visão geral', 'Gerenciar caixas', 'Pessoas', 'Atividades'],
      '/settings/sending',
    ],
    ['admin', ['Visão geral', 'Gerenciar caixas', 'Pessoas', 'Atividades'], '/'],
    ['member', [], '/'],
  ] as const)('mostra ao papel %s só o que ele alcança', async (role, expected, sending) => {
    const app = await openApp('/', { status: 'signed_in', user: { ...USER, role } });
    const items = [...app.element.querySelectorAll('.navigation a')].map((item) =>
      item.textContent.trim(),
    );
    expect(
      items.filter((item) =>
        ['Domínios', 'Envio', 'Visão geral', 'Gerenciar caixas', 'Pessoas', 'Atividades'].includes(
          item,
        ),
      ),
    ).toEqual(expected);
    await app.router.navigateByUrl('/settings/sending');
    expect(app.router.url).toBe(sending);
  });

  it('troca o idioma da página e do título na hora', async () => {
    const element = await open('/settings/appearance');
    element
      .querySelector<HTMLInputElement>(
        'shy-segmented input[value="en"], shy-segmented shy-segmented-item:last-child input',
      )
      ?.click();
    // Os textos em inglês são baixados na hora da troca.
    await vi.waitFor(() => {
      TestBed.tick();
      expect(element.querySelector('h1')?.textContent).toBe('Appearance and language');
    });
    expect(document.title).toBe('Appearance and language · Andoriko');
  });

  it('troca o tema e guarda a escolha', async () => {
    const element = await open('/settings/appearance');
    element.querySelector<HTMLElement>('[data-mode="light"]')?.click();
    TestBed.tick();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('andoriko-theme')).toBe('light');
  });

  it('sai no servidor e recarrega na tela de entrada', async () => {
    const { element, http, reloadAt, settle } = await openApp('/', SIGNED_IN);
    const button = [...element.querySelectorAll('button')].find((item) =>
      item.textContent.includes('Sair'),
    );
    button?.click();
    http.expectOne({ method: 'DELETE', url: '/api/session' }).flush(null, {
      status: 500,
      statusText: 'Erro',
    });
    await settle();
    expect(element.textContent).toContain('Não foi possível sair');
    expect(reloadAt).not.toHaveBeenCalled();

    button?.click();
    http.expectOne({ method: 'DELETE', url: '/api/session' }).flush(null);
    await settle();
    expect(reloadAt).toHaveBeenCalledWith('/login');
  });
});
