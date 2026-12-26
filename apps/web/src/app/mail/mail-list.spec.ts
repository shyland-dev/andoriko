import { TestBed } from '@angular/core/testing';
import type { MessagePage } from '@andoriko/contracts';

import { createRow, createRows, cursorOf } from '../../testing/mail';
import { MailApi, type MailQuery } from './mail-api';
import { MailList } from './mail-list';

const QUERY: MailQuery = {
  view: 'inbox',
  mailboxId: undefined,
  onlyUnread: false,
  searchText: '',
};
const FIRST = createRows(3);
const SECOND = createRows(2, 4);
const NEXT = cursorOf(createRow(3));

function setUp() {
  const read = vi.fn<MailApi['list']>();
  TestBed.configureTestingModule({ providers: [{ provide: MailApi, useValue: { list: read } }] });
  return { read, list: TestBed.inject(MailList) };
}

/** Uma resposta que chega quando o teste quiser. */
function later() {
  return Promise.withResolvers<MessagePage>();
}

describe('MailList', () => {
  it('junta a página seguinte, sem repetir conversa', async () => {
    const { read, list } = setUp();
    read.mockResolvedValueOnce({ messages: FIRST, nextCursor: NEXT });
    await list.open(QUERY);
    expect(list.hasMore()).toBe(true);

    read.mockResolvedValueOnce({ messages: [createRow(3), ...SECOND], nextCursor: null });
    await list.loadMore();
    expect(read).toHaveBeenLastCalledWith(QUERY, NEXT);
    expect(list.rows()).toEqual([...FIRST, ...SECOND]);
    expect(list.hasMore()).toBe(false);
  });

  it('descarta a resposta de uma lista que já foi trocada', async () => {
    const { read, list } = setUp();
    const slow = later();
    read.mockReturnValueOnce(slow.promise);
    const opening = list.open(QUERY);
    read.mockResolvedValueOnce({ messages: SECOND, nextCursor: null });
    await list.open({ ...QUERY, view: 'archive' });
    slow.resolve({ messages: FIRST, nextCursor: NEXT });
    await opening;
    expect(list.rows()).toEqual(SECOND);
    expect(list.hasMore()).toBe(false);
  });

  it('falha ao carregar mais sem perder o que já está na tela, e tenta de novo', async () => {
    const { read, list } = setUp();
    read.mockResolvedValueOnce({ messages: FIRST, nextCursor: NEXT });
    await list.open(QUERY);
    read.mockRejectedValueOnce(new Error('falhou'));
    await list.loadMore();
    expect(list.moreFailed()).toBe(true);
    expect(list.state()).toBe('ready');
    expect(list.rows()).toEqual(FIRST);

    read.mockResolvedValueOnce({ messages: SECOND, nextCursor: null });
    await list.loadMore();
    expect(list.moreFailed()).toBe(false);
    expect(list.rows()).toHaveLength(5);
  });

  it('mantém a lista quando a atualização falha', async () => {
    const { read, list } = setUp();
    read.mockResolvedValueOnce({ messages: FIRST, nextCursor: null });
    await list.open(QUERY);
    read.mockRejectedValueOnce(new Error('falhou'));
    expect(await list.refresh()).toBe(false);
    expect(list.state()).toBe('ready');
    expect(list.refreshing()).toBe(false);
    expect(list.rows()).toEqual(FIRST);
  });

  it('busca o que vem depois quando tudo o que estava na tela saiu', async () => {
    const { read, list } = setUp();
    read.mockResolvedValueOnce({ messages: FIRST, nextCursor: NEXT });
    await list.open(QUERY);
    const page = later();
    read.mockReturnValueOnce(page.promise);
    list.apply({ folder: 'archive' }, FIRST);
    list.refill();
    expect(list.state()).toBe('loading');
    page.resolve({ messages: SECOND, nextCursor: null });
    await vi.waitFor(() => {
      expect(list.state()).toBe('ready');
    });
    expect(list.rows()).toEqual(SECOND);
  });

  it('seleciona um intervalo e solta uma linha', async () => {
    const { read, list } = setUp();
    const rows = createRows(5);
    read.mockResolvedValueOnce({ messages: rows, nextCursor: null });
    await list.open(QUERY);
    const [, second, third, fourth] = rows;
    if (!second || !third || !fourth) throw new Error('Faltam linhas');
    list.toggle(fourth);
    list.toggle(second, true);
    expect(list.selected()).toEqual([second, third, fourth]);
    list.toggle(third);
    expect(list.selected()).toEqual([second, fourth]);
  });

  it('com tudo selecionado, inclui o que carregar depois', async () => {
    const { read, list } = setUp();
    read.mockResolvedValueOnce({ messages: FIRST, nextCursor: NEXT });
    await list.open(QUERY);
    list.selectWhole();
    read.mockResolvedValueOnce({ messages: SECOND, nextCursor: null });
    await list.loadMore();
    expect(list.selected()).toHaveLength(5);
    list.toggle(createRow(1));
    expect(list.isWholeSelected()).toBe(false);
  });
});
