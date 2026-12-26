import { openApp, SIGNED_IN } from '../../testing/open-app';

function goOnline(isOnline: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline);
  window.dispatchEvent(new Event(isOnline ? 'online' : 'offline'));
}

describe('sem conexão', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('avisa no topo enquanto durar', async () => {
    const { element, settle } = await openApp('/settings/appearance', SIGNED_IN);
    expect(element.textContent).not.toContain('Sem conexão');
    goOnline(false);
    await settle();
    expect(element.querySelector('.connection')?.textContent).toContain('Sem conexão');
    goOnline(true);
    await settle();
    expect(element.textContent).not.toContain('Sem conexão');
  });

  it('aberto sem rede, explica e volta sozinho', async () => {
    goOnline(false);
    const { element, reloadAt, settle } = await openApp('/sent', 'error');
    expect(element.querySelector('app-unavailable')?.textContent).toContain('abre sem internet');
    expect(element.querySelector('app-health-status')).toBeNull();
    goOnline(true);
    await settle();
    expect(reloadAt).toHaveBeenCalledOnce();
  });
});
