import { createRow, createRows, cursorOf } from '../../testing/mail';
import { mergeFirstPage } from './merge-page';

const [, , third] = createRows(3);
const nextCursor = third ? cursorOf(third) : null;

describe('mergeFirstPage', () => {
  it('põe a nova no começo e mantém o que já estava carregado', () => {
    const rows = createRows(6);
    const arrived = createRow(0, { unreadCount: 1 });
    const page = { messages: [arrived, ...rows.slice(0, 2)], nextCursor };
    const merged = mergeFirstPage(rows, 'antigo', page);
    expect(merged.rows.map(({ subject }) => subject)).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map((number) => `Assunto ${number.toString()}`),
    );
    expect(merged).toMatchObject({ nextCursor: 'antigo', arrived: 1 });
  });

  it('tira do trecho lido o que saiu da pasta e não repete a que subiu', () => {
    const rows = createRows(6);
    const moved = { ...createRow(0, { unreadCount: 1 }), threadId: createRow(5).threadId };
    const page = { messages: [moved, createRow(1), createRow(3)], nextCursor };
    const merged = mergeFirstPage(rows, 'antigo', page);
    expect(merged.rows.map(({ subject }) => subject)).toEqual(
      [0, 1, 3, 4, 6].map((number) => `Assunto ${number.toString()}`),
    );
  });

  it('com mais novidades do que cabe em uma página, recomeça', () => {
    const page = { messages: createRows(3), nextCursor };
    const merged = mergeFirstPage(createRows(3, 10), 'antigo', page);
    expect(merged.rows).toEqual(page.messages);
    expect(merged.nextCursor).toBe(nextCursor);
  });

  it('na última página, vale o que veio', () => {
    const page = { messages: createRows(1), nextCursor: null };
    expect(mergeFirstPage(createRows(4), null, page).rows).toEqual(page.messages);
  });
});
