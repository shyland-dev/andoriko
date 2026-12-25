import type { Overview } from '@andoriko/contracts';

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

async function open(changes: Partial<Overview> = {}) {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl('/settings/overview');
  const answer = async (overview: Overview) => {
    await vi.waitFor(() => {
      app.http.expectOne(({ url }) => url === '/api/overview').flush(overview);
    });
    await app.settle();
  };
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
});
