import { TestBed } from '@angular/core/testing';
import type { DraftId, DraftList } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const DRAFT: DraftList['drafts'][number] = {
  id: '019b4d5e-0001-7000-8000-000000000001' as DraftId,
  people: [],
  subject: '',
  snippet: 'Segue o combinado',
  updatedAt: Date.UTC(2026, 3, 1),
  hasAttachments: false,
};

async function openDrafts(drafts: DraftList['drafts'] | 'error') {
  const app = await openApp('/drafts', SIGNED_IN, { mailboxes: [MAILBOX] });
  const requests = app.http.match('/api/drafts');
  expect(requests).toHaveLength(1);
  requests.forEach((request) => {
    if (drafts === 'error') request.flush('', { status: 500, statusText: 'Erro' });
    else request.flush({ drafts });
  });
  await app.settle();
  const page = app.element.querySelector<HTMLElement>('app-drafts');
  if (page === null) throw new Error('A página não abriu');
  return { app, page };
}

describe('Drafts', () => {
  afterEach(() => {
    TestBed.inject(SnackbarService).dismissAll();
  });

  it('mostra o que falta preencher em cada rascunho', async () => {
    const { page } = await openDrafts([DRAFT]);
    expect(page.textContent).toContain('Para: sem destinatário');
    expect(page.textContent).toContain('Sem assunto');
    expect(page.textContent).toContain('Segue o combinado');
  });

  it('explica a lista vazia e a falha', async () => {
    const { page } = await openDrafts([]);
    expect(page.querySelector('shy-empty-state')).not.toBeNull();
    TestBed.resetTestingModule();
    const failed = await openDrafts('error');
    expect(failed.page.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('excluir some da lista na hora e desfazer devolve', async () => {
    const { app, page } = await openDrafts([DRAFT]);
    page.querySelector<HTMLElement>('.row > button:last-child')?.click();
    await app.settle();
    expect(page.querySelector('.row')).toBeNull();
    app.http.expectNone({ method: 'DELETE' });
    const undo = [...document.querySelectorAll('button')].find((button) =>
      button.textContent.includes('Desfazer'),
    );
    undo?.click();
    await app.settle();
    expect(page.querySelector('.row')).not.toBeNull();
  });
});
