import { TestBed } from '@angular/core/testing';
import type { DraftSaveRequest } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { MAILBOX } from '../../testing/mail';
import { openApp, SIGNED_IN, type OpenedApp } from '../../testing/open-app';
import { Composer } from './composer';

const isSave = ({ method, url }: { method: string; url: string }) =>
  method === 'PUT' && url.startsWith('/api/drafts/');

function openWith(addresses: string[]) {
  return openApp('/', SIGNED_IN, { mailboxes: [{ ...MAILBOX, addresses }] });
}

function press(key: string, target: Element = document.body): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function panel(app: OpenedApp): HTMLElement {
  const element = app.element.querySelector<HTMLElement>('app-composer-panel');
  if (element === null) throw new Error('O painel não está aberto');
  return element;
}

/** O painel é carregado à parte, na primeira vez. */
async function write(app: OpenedApp): Promise<HTMLElement> {
  press('c');
  return vi.waitFor(async () => {
    await app.settle();
    return panel(app);
  });
}

describe('ComposerPanel', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismissAll();
  });

  it('a tecla C abre com o foco em "Para" e o Escape fecha', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    expect(element.getAttribute('role')).toBe('dialog');
    expect(document.getElementById('composer-heading')?.textContent).toBe('Nova mensagem');
    expect(TestBed.inject(Composer).content()?.from).toBe('ana@example.com');

    press('Escape', element);
    await app.settle();
    expect(app.element.querySelector('app-composer-panel')).toBeNull();
    app.http.expectNone(isSave);
  });

  it('só pergunta o remetente a quem tem mais de um endereço', async () => {
    const app = await openWith(['ana@example.com', 'vendas@example.com']);
    const element = await write(app);
    expect(element.querySelector('shy-select')).not.toBeNull();
  });

  it('salva o que foi escrito e mostra que salvou', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    expect(element.querySelector('shy-select')).toBeNull();
    app.type('app-composer-panel [data-start]', 'Viagem');
    const save = await vi.waitFor(() => app.http.expectOne(isSave), { timeout: 2_000 });
    expect((save.request.body as DraftSaveRequest).content).toMatchObject({
      from: 'ana@example.com',
      subject: 'Viagem',
    });
    save.flush({ revision: 1 });
    await app.settle();
    expect(element.querySelector('[role="status"]')?.textContent).toBe('Salvo');
  });

  it('enviar sem destinatário diz o que falta', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    app.click('Enviar');
    await app.settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('destinatário');
    app.http.expectNone(isSave);
  });

  it('Ctrl+Enter aproveita o endereço que ainda está sendo digitado', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    app.type('#composer-to', 'rafael@example.org');
    element.querySelector<HTMLElement>('#composer-to')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    const save = await vi.waitFor(() => app.http.expectOne(isSave));
    expect((save.request.body as DraftSaveRequest).content.recipients).toEqual([
      { kind: 'to', name: '', address: 'rafael@example.org' },
    ]);
  });

  it('expandido, a página atrás não recebe foco', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    const shell = app.element.querySelector<HTMLElement>('shy-app-shell');
    expect(shell?.inert).toBeFalsy();
    TestBed.inject(Composer).isExpanded.set(true);
    await app.settle();
    expect(shell?.inert).toBe(true);
    expect(element.getAttribute('aria-modal')).toBe('true');
  });
});
