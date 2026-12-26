import type { Activity, ActivityId, ActivityPage } from '@andoriko/contracts';

import { openApp, SIGNED_IN } from '../../../testing/open-app';

const id = (index: number) =>
  `019b4d5e-0000-7000-8000-${index.toString().padStart(12, '0')}` as ActivityId;

const activity = (index: number, domain: string): Activity => ({
  id: id(index),
  occurredAt: Date.UTC(2026, 11, 25, 12),
  actorName: 'Bia',
  event: { kind: 'sending_provider_changed', domain, provider: 'resend' },
});

async function open() {
  const app = await openApp('/settings/activities', SIGNED_IN);
  const answer = async (page: ActivityPage | 'error', url = '/api/activities') => {
    const request = app.http.expectOne(({ urlWithParams }) => urlWithParams === url);
    if (page === 'error') request.flush('', { status: 500, statusText: 'Erro' });
    else request.flush(page);
    await app.settle();
  };
  return { ...app, answer };
}

describe('Activities', () => {
  it('diz quem fez o quê e traz as anteriores', async () => {
    const app = await open();
    await app.answer({ activities: [activity(2, 'example.com')], nextCursor: id(2) });
    expect(app.element.textContent).toContain('O envio de example.com passou para Resend');
    expect(app.element.querySelector('app-activities shy-list')?.textContent).toContain('Bia');

    app.click('Ver mais antigas');
    const older = `/api/activities?cursor=${id(2)}`;
    await app.answer('error', older);
    expect(app.element.textContent).toContain('example.com');
    app.click('Tentar');
    await app.answer({ activities: [activity(1, 'example.org')], nextCursor: null }, older);
    expect(app.element.querySelectorAll('app-activities shy-list-item')).toHaveLength(2);
    expect(app.element.textContent).not.toContain('Ver mais antigas');
  });

  it('explica a lista vazia', async () => {
    const app = await open();
    await app.answer({ activities: [], nextCursor: null });
    expect(app.element.querySelector('app-activities shy-empty-state')).not.toBeNull();
  });
});
