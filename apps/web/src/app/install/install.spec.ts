import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DialogService, OverlayService, SnackbarService } from '@shyland-dev/ui';

import { Composer } from '../compose/composer';
import { I18n } from '../i18n/i18n';
import { Session } from '../session/session';
import { Install } from './install';
import { installPrompt, listenForInstallPrompt } from './install-prompt';

const DAY = 24 * 60 * 60 * 1000;

function offer(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
  window.dispatchEvent(event);
  return event;
}

function setUp({ isSignedIn = true } = {}) {
  let answer: (reason: string) => void = () => undefined;
  const snackbar = {
    show: vi.fn<(message: string, options?: object) => object>(() => ({
      dismiss: () => {
        answer('dismiss');
      },
      closed: new Promise((resolve) => {
        answer = resolve;
      }),
    })),
  };
  const alert = vi.fn(() => Promise.resolve());
  const isOpen = signal(false);
  const modalOpen = signal(false);
  const user = signal<object | undefined>(isSignedIn ? {} : undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: Composer, useValue: { isOpen } },
      { provide: DialogService, useValue: { alert } },
      { provide: OverlayService, useValue: { modalOpen } },
      { provide: Session, useValue: { user } },
      { provide: SnackbarService, useValue: snackbar },
    ],
  });
  const install = TestBed.inject(Install);
  const wait = async (time: number) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(time);
    TestBed.tick();
  };
  return {
    alert,
    install,
    isOpen,
    modalOpen,
    snackbar,
    user,
    wait,
    messages: TestBed.inject(I18n).messages().install,
    answer: async (reason: string) => {
      answer(reason);
      await wait(0);
    },
  };
}

describe('Install', () => {
  beforeAll(() => {
    listenForInstallPrompt(window);
  });

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    installPrompt.set(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('não oferece nada onde o navegador não instala', async () => {
    const { install, snackbar, wait } = setUp();
    await wait(60_000);
    expect(install.isAvailable()).toBe(false);
    expect(snackbar.show).not.toHaveBeenCalled();
  });

  it('convida quando o navegador permite, mesmo tarde, e abre a instalação dele', async () => {
    const { install, answer, wait } = setUp();
    await wait(60_000);
    const event = offer();
    expect(event.defaultPrevented).toBe(true);
    await wait(5_000);
    expect(event.prompt).not.toHaveBeenCalled();
    await answer('action');
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(install.isAvailable()).toBe(false);
  });

  it('só convida quem entrou na conta', async () => {
    const { snackbar, user, wait } = setUp({ isSignedIn: false });
    offer();
    await wait(10_000);
    expect(snackbar.show).not.toHaveBeenCalled();
    user.set({});
    await wait(5_000);
    expect(snackbar.show).toHaveBeenCalledTimes(1);
  });

  it('quem recusa descansa por 14 dias, com o botão ainda no menu', async () => {
    const first = setUp();
    offer();
    await first.wait(5_000);
    await first.answer('dismiss');
    expect(first.install.isAvailable()).toBe(true);

    TestBed.resetTestingModule();
    const second = setUp();
    await second.wait(13 * DAY);
    expect(second.snackbar.show).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    vi.setSystemTime(Date.now() + 2 * DAY);
    const third = setUp();
    await third.wait(5_000);
    expect(third.snackbar.show).toHaveBeenCalledTimes(1);
  });

  it('recusar a instalação do navegador também conta como recusa', async () => {
    const { install, wait } = setUp();
    offer('dismissed');
    await wait(0);
    await install.start();
    offer();
    TestBed.resetTestingModule();
    const again = setUp();
    await again.wait(10_000);
    expect(again.snackbar.show).not.toHaveBeenCalled();
  });

  it.each(['isOpen', 'modalOpen'] as const)(
    'sai da frente (%s), sem contar como recusa',
    async (name) => {
      const { snackbar, wait, ...parts } = setUp();
      const isOpen = parts[name];
      offer();
      isOpen.set(true);
      await wait(10_000);
      expect(snackbar.show).not.toHaveBeenCalled();
      isOpen.set(false);
      await wait(5_000);
      expect(snackbar.show).toHaveBeenCalledTimes(1);
      isOpen.set(true);
      await wait(0);
      expect(localStorage).toHaveLength(0);
    },
  );

  it('no iPhone mostra os passos, e nada depois de instalado', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS)');
    const { alert, answer, install, messages, wait } = setUp();
    await wait(5_000);
    expect(install.isAvailable()).toBe(true);
    await answer('action');
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ message: messages.steps }));

    TestBed.resetTestingModule();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) => ({ matches: query.includes('standalone') }) as MediaQueryList,
    );
    expect(setUp().install.isAvailable()).toBe(false);
  });

  it('confirma quando a instalação termina', async () => {
    const { install, messages, snackbar, wait } = setUp();
    offer();
    window.dispatchEvent(new Event('appinstalled'));
    await wait(10_000);
    expect(install.isAvailable()).toBe(false);
    expect(snackbar.show.mock.calls.map(([message]) => message)).toEqual([messages.done]);
  });
});
