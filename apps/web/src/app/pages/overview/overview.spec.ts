import type { Overview, VersionInfo } from '@andoriko/contracts';

import { openApp, SIGNED_IN } from '../../../testing/open-app';

const ID = '019b4d5e-0001-7000-8000-000000000001';
const DAYS = Array.from({ length: 30 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10),
  received: index,
  sent: 0,
}));
const OVERVIEW: Overview = {
  days: DAYS,
  outcomes: { delivered: 1234, delayed: 0, bounced: 2, complained: 0, unknown: 1 },
  unsent: 0,
  failedDeliveries: [],
  failedTotal: 0,
  databaseBytes: 2_500_000_000,
  backupProblem: null,
  sentThisMonth: 12,
};

const VERSION: VersionInfo = {
  installed: '0.1.0',
  latest: '0.1.0',
  isOutdated: false,
  installedBy: 'cli',
};

async function open(changes: Partial<Overview> = {}, version: VersionInfo | 'error' = VERSION) {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/overview');
  const answer = async (overview: Overview) => {
    await vi.waitFor(() => {
      app.http.expectOne(({ url }) => url === '/api/overview').flush(overview);
    });
    await app.settle();
  };
  await vi.waitFor(() => {
    const request = app.http.expectOne('/api/version');
    if (version === 'error') request.flush('', { status: 500, statusText: 'Erro' });
    else request.flush(version);
  });
  await answer({ ...OVERVIEW, ...changes });
  return { ...app, answer };
}

describe('OverviewPage', () => {
  it('soma o período, mostra o dia apontado e tem a tabela', async () => {
    const { element, settle } = await open();
    const [received, sent] = element.querySelectorAll('app-daily-chart');
    expect(received?.querySelector('.readout')?.textContent).toContain('435');
    received?.querySelectorAll('.day')[4]?.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(received?.querySelector('.readout')?.textContent).toMatch(/4\s+5 de dez/);
    expect(sent?.querySelector('.plot')).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(30);
    expect(element.textContent).toContain('1.234');
    expect(element.textContent).toMatch(/2,5\sGB de 10\sGB/);
    expect(element.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('25');
  });

  it('sem falhas, não mostra nada delas', async () => {
    const { element } = await open();
    expect(element.querySelector('app-overview shy-list')).toBeNull();
    expect(element.querySelector('app-overview shy-alert')).toBeNull();
  });

  it('avisa quando o backup falhou e leva até ele', async () => {
    const { element } = await open({ backupProblem: 'failed' });
    expect(element.querySelector('app-overview shy-alert')?.textContent).toContain('backup falhou');
    expect(element.querySelector('app-overview shy-alert a')?.getAttribute('href')).toBe(
      '/settings/backup',
    );
  });

  it('tenta de novo e recarrega, mas não quando falta a caixa', async () => {
    const delivery = { id: ID, receivedAt: 1, size: 10, hasMailbox: true };
    const app = await open({
      unsent: 1,
      failedTotal: 2,
      failedDeliveries: [
        { ...delivery, recipient: 'ana@example.com' },
        {
          ...delivery,
          id: ID.replace(/1$/, '2'),
          recipient: 'sumiu@example.com',
          hasMailbox: false,
        },
      ],
    });
    const buttons = app.element.querySelectorAll<HTMLButtonElement>('app-overview shy-list button');
    expect(buttons[1]?.disabled).toBe(true);
    expect(app.element.textContent).toContain('não está em nenhuma caixa aberta');
    buttons[0]?.click();
    app.http
      .expectOne({ method: 'POST', url: `/api/overview/failed-deliveries/${ID}/retry` })
      .flush(null, { status: 204, statusText: 'No Content' });
    await app.answer(OVERVIEW);
    expect(app.element.querySelector('app-overview shy-list')).toBeNull();
  });

  it('mostra a versão nova, com o que mudou e como atualizar', async () => {
    const { element } = await open({}, { ...VERSION, latest: '0.2.0', isOutdated: true });
    const section = element.querySelector('app-version-section');
    expect(section?.textContent).toContain('A versão 0.2.0 está disponível.');
    expect(section?.textContent).toContain('pnpm andoriko install');
    expect(section?.querySelector('a')?.getAttribute('href')).toBe(
      'https://github.com/shyland-dev/andoriko/releases/tag/v0.2.0',
    );
  });

  it('explica a atualização de quem instalou pelo botão, sem comandos', async () => {
    const { element } = await open(
      {},
      { ...VERSION, latest: '0.2.0', isOutdated: true, installedBy: 'button' },
    );
    const section = element.querySelector('app-version-section');
    expect(section?.textContent).toContain('Retry build');
    expect(section?.querySelector('pre')).toBeNull();
  });

  it('sem versão nova, ou sem saber, não avisa nem mostra comandos', async () => {
    const { element } = await open();
    const section = element.querySelector('app-version-section');
    expect(section?.textContent).toContain('É a mais nova.');
    expect(section?.querySelector('shy-alert, pre')).toBeNull();
  });

  it('a falha da versão não atrapalha o resto', async () => {
    const { element } = await open({}, 'error');
    expect(element.querySelector('app-version-section')?.textContent).toContain('Não deu para');
    expect(element.textContent).toContain('1.234');
  });
});
