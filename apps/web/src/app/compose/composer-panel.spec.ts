import { TestBed } from '@angular/core/testing';
import type { DraftSaveRequest, Mailbox } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { MAILBOX, OTHER_MAILBOX } from '../../testing/mail';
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

  it('trocar de endereço troca a assinatura sem mexer no texto', async () => {
    const say = (text: string): Mailbox['signature'] => [
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ];
    const app = await openApp('/', SIGNED_IN, {
      mailboxes: [
        { ...MAILBOX, signature: say('Ana, em casa') },
        { ...OTHER_MAILBOX, signature: say('Ana, no trabalho') },
      ],
    });
    const element = await write(app);
    const composer = TestBed.inject(Composer);
    const signature = () => element.querySelector('app-signature-view')?.textContent;
    await vi.waitFor(async () => {
      await app.settle();
      expect(signature()).toBe('Ana, em casa');
    });

    composer.update({ body: say('Oi') });
    composer.update({ from: 'ana@example.org' });
    await app.settle();
    expect(signature()).toBe('Ana, no trabalho');
    expect(composer.content()?.body).toEqual(say('Oi'));

    element.querySelector<HTMLElement>('[aria-label^="Tirar a assinatura"]')?.click();
    await app.settle();
    expect(signature()).toBeUndefined();
    expect(composer.content()?.hasSignature).toBe(false);
    app.click('Incluir assinatura');
    await app.settle();
    expect(signature()).toBe('Ana, no trabalho');
  });

  it('a assinatura sozinha não cria um rascunho', async () => {
    const signature: Mailbox['signature'] = [
      { type: 'paragraph', content: [{ type: 'text', text: 'Ana' }] },
    ];
    const app = await openApp('/', SIGNED_IN, { mailboxes: [{ ...MAILBOX, signature }] });
    const element = await write(app);
    press('Escape', element);
    await app.settle();
    app.http.expectNone(isSave);
  });

  it('sugere quem a pessoa conhece, e a escolha vira destinatário', async () => {
    const app = await openWith(['ana@example.com']);
    const element = await write(app);
    app.http.expectOne('/api/correspondents').flush({
      correspondents: [{ name: 'João Dias', address: 'joao@example.org' }],
    });
    await app.settle();
    app.type('app-composer-panel shy-chip-input input', 'joa');
    await app.settle();
    const option = document.querySelector<HTMLElement>('[role="option"]');
    expect(option?.textContent).toContain('joao@example.org');
    const field = element.querySelector('shy-chip-input input');
    if (field !== null) press('Enter', field);
    await app.settle();
    expect(TestBed.inject(Composer).content()?.recipients).toEqual([
      { kind: 'to', name: 'João Dias', address: 'joao@example.org' },
    ]);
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
