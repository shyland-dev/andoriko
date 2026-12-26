import type { SessionState } from '@andoriko/contracts';

import { openApp, SIGNED_IN } from '../../testing/open-app';

const SETUP: SessionState = { status: 'setup' };
const SIGNED_OUT: SessionState = { status: 'signed_out' };

describe('requireStatus', () => {
  it.each([
    [SETUP, '/', '/setup'],
    [SETUP, '/login', '/setup'],
    [SIGNED_OUT, '/', '/login'],
    [SIGNED_OUT, '/settings/appearance', '/login'],
    [SIGNED_OUT, '/setup', '/login'],
    [SIGNED_IN, '/login', '/'],
    [SIGNED_IN, '/setup', '/'],
    [SIGNED_IN, '/settings/appearance', '/settings/appearance'],
  ])('com %o, %s abre %s', async (session, url, expected) => {
    const { router } = await openApp(url, session);
    expect(router.url).toBe(expected);
  });

  it('só mostra o menu para quem entrou', async () => {
    const { element } = await openApp('/login', SIGNED_OUT);
    expect(element.querySelector('.navigation')).toBeNull();
  });

  it('sem resposta, explica e deixa tentar de novo no mesmo endereço', async () => {
    const { element, reloadAt } = await openApp('/settings/appearance', 'error');
    expect(element.querySelector('main')?.textContent).toContain('Sem resposta do servidor');
    element.querySelector<HTMLButtonElement>('shy-empty-state button')?.click();
    expect(reloadAt).toHaveBeenCalledOnce();
  });
});
