import { TestBed } from '@angular/core/testing';
import type { MessageChangeResult, MessageRow } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { createRow, createRows, cursorOf, MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN, type OpenedApp } from '../../../testing/open-app';
import { MailList } from '../../mail/mail-list';

const CHANGES = { method: 'POST', url: '/api/messages/changes' };

function find(scope: ParentNode, label: string): HTMLElement {
  const found = [...scope.querySelectorAll<HTMLElement>('button, input')].find(
    (item) => item.getAttribute('aria-label') === label || item.textContent.trim() === label,
  );
  if (found === undefined) throw new Error(`Controle não encontrado: ${label}`);
  return found;
}

function lines(app: OpenedApp): string[] {
  return [...app.element.querySelectorAll('app-message-line .subject')].map(
    ({ textContent }) => textContent,
  );
}

function openWith(rows: MessageRow[], url = '/', nextCursor: string | null = null) {
  const list = vi.fn<OpenedApp['list']>(() => ({ messages: rows, nextCursor }));
  return openApp(url, SIGNED_IN, { mailboxes: [MAILBOX], list }).then((app) => ({ app, list }));
}

function undoOf(row: MessageRow): MessageChangeResult {
  return {
    undo: [{ change: { folder: 'inbox' }, target: { messageIds: [row.id] } }],
    hasMore: false,
  };
}

async function search(app: OpenedApp, text: string): Promise<void> {
  app.type('input[type="text"]', text);
  app.submit();
  await app.settle();
}

describe('Mail', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(async () => {
    TestBed.inject(SnackbarService).dismissAll();
    await vi.waitFor(() => {
      expect(document.querySelector('shy-snackbar-outlet button')).toBeNull();
    });
  });

  it('mostra as conversas da pasta', async () => {
    const { app, list } = await openWith([
      createRow(1, { unreadCount: 1, messageCount: 3, people: ['Bia', 'Ana'] }),
      createRow(2, { subject: '', isUnreadable: true, people: [] }),
    ]);
    expect(list.mock.lastCall?.[0].params.toString()).toBe('view=inbox');
    expect(lines(app)).toEqual(['Assunto 1', 'Sem assunto']);
    const text = app.element.querySelector('main')?.textContent ?? '';
    expect(text).toContain('Bia, Ana');
    expect(text).toContain('Não lida');
    expect(text).toContain('Remetente desconhecido');
    expect(text).toContain('Não foi possível ler esta mensagem.');
  });

  it('nos enviados, mostra para quem foi e só deixa excluir', async () => {
    const row = createRow(1, { folder: 'sent', people: ['Bia', 'caio@example.org'] });
    const { app } = await openWith([row, createRow(2, { folder: 'sent', people: [] })], '/sent');
    const text = app.element.querySelector('main')?.textContent ?? '';
    expect(text).toContain('Para: Bia, caio@example.org');
    expect(text).toContain('sem destinatário informado');
    find(app.element, 'Selecionar Assunto 1').click();
    await app.settle();
    expect(find(app.element, 'Excluir')).toBeTruthy();
    expect(app.element.textContent).not.toContain('Arquivar');
  });

  it('mostra o envio com problema na linha e no menu', async () => {
    const row = createRow(1, { folder: 'sent', problem: 'failed' });
    const app = await openApp('/sent', SIGNED_IN, {
      mailboxes: [{ ...MAILBOX, problems: 1 }],
      list: () => ({ messages: [row], nextCursor: null }),
    });
    expect(app.element.querySelector('app-message-line')?.textContent).toContain('Não saiu');
    const menu = app.element.querySelector('app-mail-navigation');
    expect(menu?.innerHTML).toContain('1 com problema');
  });

  it('nos agendados, mostra para quem vai e a hora, sem ações de pasta', async () => {
    const receivedAt = new Date(2030, 4, 6, 14, 30).getTime();
    const row = createRow(1, { folder: 'scheduled', people: ['Bia'], receivedAt });
    const { app } = await openWith([row], '/scheduled');
    const text = app.element.querySelector('app-message-line')?.textContent ?? '';
    expect(text).toContain('Para: Bia');
    expect(text).toContain('06/05/2030, 14:30');
    find(app.element, 'Selecionar Assunto 1').click();
    await app.settle();
    expect(app.element.querySelector('app-action-bar button')).toBeNull();
  });

  it('mostra o texto de quem enviou como texto', async () => {
    const { app } = await openWith([createRow(1, { subject: '<img src=x onerror=alert(1)>' })]);
    expect(lines(app)).toEqual(['<img src=x onerror=alert(1)>']);
    expect(app.element.querySelector('app-message-line img')).toBeNull();
  });

  it('filtra por caixa e por não lidas', async () => {
    const { app, list } = await openWith([], `/archive?mailbox=${OTHER_MAILBOX.id}`);
    expect(list.mock.lastCall?.[0].params.toString()).toBe(
      `view=archive&mailboxId=${OTHER_MAILBOX.id}`,
    );
    app.click('Só não lidas');
    await app.settle();
    expect(list.mock.lastCall?.[0].params.get('unread')).toBe('true');
    expect(app.element.textContent).toContain('Nenhuma não lida');
  });

  it('com mais de uma caixa, mostra a contagem de cada uma e a origem da conversa', async () => {
    const app = await openApp('/', SIGNED_IN, {
      mailboxes: [MAILBOX, OTHER_MAILBOX],
      list: () => ({ messages: [createRow(1, { mailboxId: OTHER_MAILBOX.id })], nextCursor: null }),
    });
    const badges = [...app.element.querySelectorAll('app-mail-navigation [aria-label$="lidas"]')];
    expect(badges.map((badge) => badge.getAttribute('aria-label'))).toEqual([
      '5 não lidas',
      '2 não lidas',
      '3 não lidas',
    ]);
    expect(app.element.querySelector('app-message-line .origin')?.textContent).toContain(
      'Trabalho',
    );
  });

  it('busca sem pôr o texto no endereço e pode sair da pasta', async () => {
    const { app, list } = await openWith([]);
    await search(app, ' de:bia nota ');
    const request = list.mock.lastCall?.[0];
    expect(request?.urlWithParams).toBe('/api/messages/search');
    expect(request?.body).toMatchObject({ text: 'de:bia nota', view: 'inbox' });
    expect(app.router.url).toBe('/');
    expect(app.element.textContent).toContain('Nada encontrado');

    app.element.querySelector<HTMLInputElement>('shy-segmented-item:last-child input')?.click();
    await app.settle();
    expect(list.mock.lastCall?.[0].body).toMatchObject({ view: 'all' });

    find(app.element, 'Limpar busca').click();
    await app.settle();
    expect(list.mock.lastCall?.[0].urlWithParams).toBe('/api/messages?view=inbox');
  });

  it('arquiva na hora e desfaz', async () => {
    const rows = createRows(3);
    const [first] = rows;
    if (first === undefined) throw new Error('Falta a linha');
    const { app } = await openWith(rows);
    find(app.element, 'Selecionar Assunto 1').click();
    await app.settle();
    expect(app.element.querySelector('.selected')?.textContent.trim()).toBe('1 selecionada');

    find(app.element, 'Arquivar').click();
    const request = app.http.expectOne(CHANGES);
    expect(request.request.body).toEqual({
      change: { folder: 'archive' },
      target: { threadIds: [first.threadId], view: 'inbox' },
    });
    request.flush(undoOf(first));
    await app.settle();
    expect(lines(app)).toEqual(['Assunto 2', 'Assunto 3']);
    expect(document.body.textContent).toContain('Conversa arquivada');

    find(document, 'Desfazer').click();
    await vi.waitFor(() => {
      app.http.expectOne(CHANGES).flush({ undo: [], hasMore: false });
    });
    await app.settle();
    expect(lines(app)).toEqual(['Assunto 1', 'Assunto 2', 'Assunto 3']);
  });

  it('volta ao que era quando a mudança falha', async () => {
    const { app } = await openWith(createRows(2));
    find(app.element, 'Selecionar Assunto 1').click();
    await app.settle();
    find(app.element, 'Excluir').click();
    app.http.expectOne(CHANGES).flush('', { status: 500, statusText: 'Erro' });
    await app.settle();
    expect(document.body.textContent).toContain('Não foi possível concluir. Nada mudou.');
    expect(lines(app)).toEqual(['Assunto 1', 'Assunto 2']);
  });

  it('muda a pasta inteira, até o que não foi carregado', async () => {
    const rows = createRows(2);
    const { app } = await openWith(rows, '/spam', cursorOf(createRow(2)));
    find(app.element, 'Selecionar as conversas carregadas').click();
    await app.settle();
    app.click('Selecionar tudo em Spam');
    await app.settle();
    find(app.element, 'Não é spam').click();
    const first = app.http.expectOne(CHANGES);
    expect(first.request.body).toEqual({
      change: { folder: 'inbox' },
      target: { view: 'spam', until: rows[0]?.receivedAt },
    });
    first.flush({ undo: [], hasMore: true });
    // O limite por pedido foi atingido: o mesmo pedido continua.
    await vi.waitFor(() => {
      app.http.expectOne(CHANGES).flush({ undo: [], hasMore: false });
    });
    await app.settle();
  });

  it('sai da busca ao escolher a pasta já aberta, mas não ao clicar na conversa aberta', async () => {
    const { app, list } = await openWith([createRow(1)]);
    const field = app.element.querySelector<HTMLInputElement>('input[type="text"]');
    await search(app, 'nota');
    const line = () => app.element.querySelector<HTMLElement>('app-message-line .content');
    line()?.click();
    await app.settle();
    line()?.click();
    await app.settle();
    expect(field?.value).toBe('nota');

    const folder = app.element.querySelector<HTMLElement>('app-mail-navigation a[href="/"]');
    folder?.click();
    await app.settle();
    folder?.click();
    await app.settle();
    expect(field?.value).toBe('');
    expect(list.mock.lastCall?.[0].urlWithParams).toBe('/api/messages?view=inbox');
  });

  it('na busca, não oferece a pasta inteira', async () => {
    const { app } = await openWith(createRows(2), '/', cursorOf(createRow(2)));
    await search(app, 'nota');
    find(app.element, 'Selecionar as conversas carregadas').click();
    await app.settle();
    expect(app.element.textContent).toContain('2 selecionadas');
    expect(app.element.textContent).not.toContain('Selecionar tudo em');
  });

  it('marca a estrela só na mensagem mais recente', async () => {
    const { app } = await openWith([createRow(1, { messageCount: 4 })]);
    const star = find(app.element, 'Estrela');
    star.click();
    const request = app.http.expectOne(CHANGES);
    expect(request.request.body).toEqual({
      change: { isStarred: true },
      target: { messageIds: [createRow(1).id] },
    });
    request.flush({ undo: [], hasMore: false });
    await app.settle();
    expect(find(app.element, 'Estrela').getAttribute('aria-pressed')).toBe('true');
  });

  it('seleciona pelo teclado', async () => {
    const { app } = await openWith(createRows(2));
    const row = app.element.querySelector('[role="row"]');
    row?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await app.settle();
    expect(app.element.querySelector('[role="row"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('explica a falha e tenta de novo', async () => {
    const app = await openApp('/', SIGNED_IN, { list: () => undefined });
    expect(app.element.textContent).toContain('Não foi possível carregar as conversas');
    app.list = () => ({ messages: createRows(1), nextCursor: null });
    app.click('Tentar novamente');
    await app.settle();
    expect(lines(app)).toEqual(['Assunto 1']);
  });

  it('sem caixa, diz como criar', async () => {
    const app = await openApp('/', SIGNED_IN);
    expect(app.element.textContent).toContain('Nenhuma caixa por aqui ainda');
  });

  it('mostra a mensagem nova sem recarregar nem perder a seleção', async () => {
    const rows = createRows(2);
    const { app, list } = await openWith(rows);
    find(app.element, 'Selecionar Assunto 2').click();
    await app.settle();

    list.mockImplementation(() => ({
      messages: [createRow(0, { unreadCount: 1 }), ...rows],
      nextCursor: null,
    }));
    app.socket.open();
    await vi.waitFor(async () => {
      await app.settle();
      expect(lines(app)).toEqual(['Assunto 0', 'Assunto 1', 'Assunto 2']);
    });
    expect(app.element.querySelector('.selected')?.textContent.trim()).toBe('1 selecionada');
    expect(app.element.textContent).toContain('Chegou 1 conversa');
  });

  it('não lê a lista no meio de uma mudança', async () => {
    const rows = createRows(2);
    const { app, list } = await openWith(rows);
    find(app.element, 'Selecionar Assunto 1').click();
    await app.settle();
    find(app.element, 'Arquivar').click();
    const request = app.http.expectOne(CHANGES);
    const reads = list.mock.calls.length;
    const sync = TestBed.inject(MailList).sync();
    expect(app.http.match(({ url }) => url === '/api/messages')).toHaveLength(0);
    await sync;

    list.mockImplementation(() => ({ messages: rows.slice(1), nextCursor: null }));
    request.flush({ undo: [], hasMore: false });
    await app.settle();
    expect(list.mock.calls.length).toBe(reads + 1);
    expect(lines(app)).toEqual(['Assunto 2']);
  });
});
