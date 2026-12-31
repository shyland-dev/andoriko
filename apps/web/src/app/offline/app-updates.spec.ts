import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { OverlayService, SnackbarService } from '@shyland-dev/ui';
import { Subject } from 'rxjs';

import { Composer } from '../compose/composer';
import { Uploads } from '../compose/uploads';
import { I18n } from '../i18n/i18n';
import { RELOAD_AT } from '../session/session';
import { AppUpdates } from './app-updates';

const HOUR = 60 * 60 * 1000;

function setUp({ canClose = true, isUploading = false } = {}) {
  const versionUpdates = new Subject<{ type: string }>();
  const unrecoverable = new Subject<object>();
  const checkForUpdate = vi.fn<() => Promise<boolean>>(() => Promise.reject(new Error('sem rede')));
  const reloadAt = vi.fn();
  const isOpen = signal(false);
  let answer: (reason: string) => void = () => undefined;
  const dismiss = vi.fn(() => {
    answer('dismiss');
  });
  const show = vi.fn<(message: string, options?: object) => object>(() => ({
    dismiss,
    closed: new Promise((resolve) => {
      answer = resolve;
    }),
  }));
  TestBed.configureTestingModule({
    providers: [
      { provide: Location, useValue: { path: (hash?: boolean) => (hash ? '/novo#abc' : '/novo') } },
      { provide: Composer, useValue: { isOpen, close: () => Promise.resolve(canClose) } },
      { provide: OverlayService, useValue: { modalOpen: signal(false) } },
      { provide: RELOAD_AT, useValue: reloadAt },
      { provide: SnackbarService, useValue: { show } },
      { provide: Uploads, useValue: { isActive: signal(isUploading) } },
      {
        provide: SwUpdate,
        useValue: { isEnabled: true, versionUpdates, unrecoverable, checkForUpdate },
      },
    ],
  });
  void TestBed.inject(I18n).setLocale('pt-BR');
  const updates = TestBed.inject(AppUpdates);
  const settle = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  };
  return {
    checkForUpdate,
    dismiss,
    isOpen,
    reloadAt,
    settle,
    show,
    unrecoverable,
    updates,
    announce: async (type: string) => {
      versionUpdates.next({ type });
      await settle();
    },
    answer: async (reason: string) => {
      answer(reason);
      await settle();
    },
  };
}

describe('AppUpdates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('só avisa quando a versão nova está pronta, e recarrega se a pessoa pedir', async () => {
    const { announce, answer, reloadAt, show, updates } = setUp();
    await announce('VERSION_DETECTED');
    expect(show).not.toHaveBeenCalled();
    await announce('VERSION_READY');
    expect(show).toHaveBeenCalledOnce();
    expect(reloadAt).not.toHaveBeenCalled();
    await answer('action');
    expect(updates.isReady()).toBe(true);
    expect(reloadAt).toHaveBeenCalledExactlyOnceWith('/novo#abc');
  });

  it('quem fecha o aviso não o vê de novo, mas ainda pode atualizar pelo menu', async () => {
    const { announce, answer, reloadAt, show, updates } = setUp();
    await announce('VERSION_READY');
    await answer('dismiss');
    await announce('VERSION_READY');
    expect(show).toHaveBeenCalledOnce();
    expect(reloadAt).not.toHaveBeenCalled();
    expect(updates.isReady()).toBe(true);
  });

  it('sai da frente de quem escreve, e volta depois', async () => {
    const { announce, dismiss, isOpen, reloadAt, settle, show, updates } = setUp();
    await announce('VERSION_READY');
    isOpen.set(true);
    await settle();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(updates.isOffering()).toBe(false);
    isOpen.set(false);
    await settle();
    expect(updates.isOffering()).toBe(true);
    expect(show).toHaveBeenCalledTimes(2);
    expect(reloadAt).not.toHaveBeenCalled();
  });

  it.each([{ canClose: false }, { isUploading: true }])(
    'não recarrega com algo por salvar: %j',
    async (options) => {
      const { reloadAt, show, updates } = setUp(options);
      await updates.apply();
      expect(reloadAt).not.toHaveBeenCalled();
      expect(show).toHaveBeenCalledWith(expect.stringContaining('salv'), { intent: 'danger' });
    },
  );

  it('uma página desconhecida abre na versão nova, se houver, sem perder o token do link', async () => {
    const { checkForUpdate, isOpen, reloadAt, updates } = setUp();
    await updates.retryOnNewVersion();
    checkForUpdate.mockResolvedValue(false);
    await updates.retryOnNewVersion();
    checkForUpdate.mockResolvedValue(true);
    isOpen.set(true);
    await updates.retryOnNewVersion();
    expect(reloadAt).not.toHaveBeenCalled();
    isOpen.set(false);
    await updates.retryOnNewVersion();
    expect(reloadAt).toHaveBeenCalledExactlyOnceWith('/novo#abc');
  });

  it('oferece recarregar quando a versão em uso se perdeu', async () => {
    const { settle, show, unrecoverable } = setUp();
    unrecoverable.next({});
    await settle();
    expect(show).toHaveBeenCalledOnce();
  });

  it('procura versão nova de hora em hora, e uma falha não quebra nada', async () => {
    const { checkForUpdate } = setUp();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(checkForUpdate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(checkForUpdate).toHaveBeenCalledTimes(2);
  });
});
