import { TestBed } from '@angular/core/testing';
import { CommandPaletteService, SnackbarService } from '@shyland-dev/ui';

import { createMessage, createRow, createRows, MAILBOX } from '../../testing/mail';
import { openApp, SIGNED_IN, type OpenedApp } from '../../testing/open-app';
import { Commands } from './commands';

const CHANGES = { method: 'POST', url: '/api/messages/changes' };

function open(url = '/') {
  return openApp(url, SIGNED_IN, {
    mailboxes: [MAILBOX],
    list: () => ({ messages: createRows(3), nextCursor: null }),
    thread: () => ({ messages: [createMessage(1)], isTruncated: false }),
    body: () => ({ text: 'Olá', html: null, isTruncated: false }),
  });
}

function press(key: string, target: Element = document.body, options: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
}

const threadOf = (app: OpenedApp) =>
  app.router.parseUrl(app.router.url).queryParamMap.get('thread');

describe('Commands', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismissAll();
  });

  it('anda entre as conversas, arquiva a aberta e fecha', async () => {
    const app = await open(`/?thread=${createRow(1).threadId}`);
    press('j');
    await app.settle();
    expect(threadOf(app)).toBe(createRow(2).threadId);
    press('k');
    await app.settle();
    expect(threadOf(app)).toBe(createRow(1).threadId);
    press('e');
    app.http.expectOne(CHANGES).flush({ undo: [], hasMore: false });
    await app.settle();
    expect(threadOf(app)).toBeNull();
  });

  it('não muda nada sem conversa aberta, seleção ou foco na lista', async () => {
    const app = await open();
    press('e');
    press('#');
    app.http.expectNone(CHANGES);
  });

  it('não atrapalha quem escreve nem as teclas do navegador', async () => {
    const app = await open(`/?thread=${createRow(1).threadId}`);
    const field = app.element.querySelector('input[type="text"]');
    if (field === null) throw new Error('Falta o campo');
    press('e', field);
    press('e', document.body, { ctrlKey: true });
    app.http.expectNone(CHANGES);
  });

  it('dá para desligar as teclas, e a paleta continua', async () => {
    const app = await open(`/?thread=${createRow(1).threadId}`);
    TestBed.inject(Commands).setKeys(false);
    press('e');
    app.http.expectNone(CHANGES);
    const palette = vi
      .spyOn(TestBed.inject(CommandPaletteService), 'open')
      .mockResolvedValue(undefined);
    press('k', document.body, { ctrlKey: true });
    const commands = palette.mock.lastCall?.[0].commands ?? [];
    expect(commands.map(({ label }) => label)).toEqual(
      expect.arrayContaining(['Arquivar', 'Caixa de entrada', 'Segurança']),
    );
    expect(commands.some(({ shortcut }) => shortcut !== undefined)).toBe(false);
  });
});
