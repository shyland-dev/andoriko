import type { Backup, BackupId } from '@andoriko/contracts';

import { openApp, USER } from '../../../testing/open-app';

const URL = '/api/backups';
const BACKUP: Backup = {
  id: '019b4d5e-0001-7000-8000-000000000001' as BackupId,
  trigger: 'automatic',
  status: 'complete',
  phase: 'check_files',
  startedAt: 1,
  finishedAt: 2,
  failure: null,
  damaged: 0,
  messages: 1200,
  files: 1,
  bytes: 2048,
};

async function open(backups: Backup[], user = USER) {
  const app = await openApp('/settings/appearance', { status: 'signed_in', user });
  void app.router.navigateByUrl('/settings/backup');
  const answer = async (list: Backup[]) => {
    await vi.waitFor(() => {
      app.http.expectOne({ method: 'GET', url: URL }).flush({ backups: list });
    }, 4_000);
    await app.settle();
  };
  await answer(backups);
  return { ...app, answer };
}

describe('BackupPage', () => {
  it('mostra o que cada cópia tem e por que uma falhou', async () => {
    const failed = { status: 'failed', failure: 'damaged', damaged: 2 } as const;
    const { element } = await open([
      { ...BACKUP, ...failed, id: BACKUP.id.replace(/1$/, '2') as BackupId },
      BACKUP,
    ]);
    const items = element.querySelectorAll('app-backup shy-list-item');
    expect(items[0]?.textContent).toContain('2 itens estão diferentes ou faltando');
    expect(items[0]?.textContent).not.toContain('1.200');
    expect(items[1]?.textContent).toContain('Pronta e conferida');
    expect(items[1]?.textContent).toMatch(/1\.200 mensagens, 1 arquivo, 2\skB/);
  });

  it('começa uma cópia e acompanha até terminar', async () => {
    const app = await open([]);
    expect(app.element.textContent).toContain('Nenhuma cópia ainda');
    app.click('Fazer backup agora');
    app.http.expectOne({ method: 'POST', url: URL }).flush(null);
    await app.answer([{ ...BACKUP, status: 'running', phase: 'files', finishedAt: null }]);
    const button = app.element.querySelector<HTMLButtonElement>('app-backup .start');
    expect(app.element.textContent).toContain('Copiando originais e anexos');
    expect(button?.disabled).toBe(true);
    // A leitura seguinte vem sozinha.
    await app.answer([BACKUP]);
    expect(app.element.textContent).toContain('Pronta e conferida');
    expect(button?.disabled).toBe(false);
  });

  it('o dono baixa as que estão prontas, depois de conferir a identidade', async () => {
    const failed = { ...BACKUP, status: 'failed', id: BACKUP.id.replace(/1$/, '2') as BackupId };
    const app = await open([failed as Backup, BACKUP]);
    const buttons = app.element.querySelectorAll<HTMLButtonElement>('app-backup shy-list button');
    expect(buttons).toHaveLength(1);
    const links: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      links.push(this.pathname);
    });
    buttons[0]?.click();
    const url = `${URL}/${BACKUP.id}/download`;
    app.http.expectOne({ method: 'POST', url }).flush(null);
    await app.settle();
    expect(links).toEqual([url]);
  });

  it('um admin vê as cópias, mas não baixa', async () => {
    const app = await open([BACKUP], { ...USER, role: 'admin' });
    expect(app.element.textContent).toContain('Pronta e conferida');
    expect(app.element.querySelector('app-backup shy-list button')).toBeNull();
  });

  it('não abre para um membro', async () => {
    const app = await openApp('/settings/backup', {
      status: 'signed_in',
      user: { ...USER, role: 'member' },
    });
    expect(app.router.url).not.toContain('backup');
    app.http.expectNone(URL);
  });
});
