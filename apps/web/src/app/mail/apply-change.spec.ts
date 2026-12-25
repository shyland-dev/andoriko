import { createRow } from '../../testing/mail';
import { applyChange, restoreRows } from './apply-change';

const [a, b, c] = [
  createRow(1, { unreadCount: 2, messageCount: 3 }),
  createRow(2, { isStarred: true }),
  createRow(3),
];
const rows = [a, b, c];

describe('applyChange', () => {
  it('marca como lida e como não lida', () => {
    const [read] = applyChange(rows, new Set([a]), { isRead: true }, 'inbox');
    expect(read?.unreadCount).toBe(0);
    const [unread] = applyChange(rows, new Set([a]), { isRead: false }, 'inbox');
    expect(unread?.unreadCount).toBe(3);
  });

  it('tira da lista o que mudou de pasta', () => {
    expect(applyChange(rows, new Set([a, c]), { folder: 'archive' }, 'inbox')).toEqual([b]);
  });

  it('em todos os e-mails, só spam e lixeira saem', () => {
    const changed = new Set([b]);
    expect(applyChange(rows, changed, { folder: 'archive' }, 'all')).toHaveLength(3);
    expect(applyChange(rows, changed, { folder: 'spam' }, 'all')).toEqual([a, c]);
    expect(applyChange(rows, changed, { folder: 'trash' }, 'all')).toEqual([a, c]);
  });

  it('uma enviada não vai para a entrada nem para o arquivo', () => {
    const sent = createRow(4, { folder: 'sent' });
    const changed = new Set([sent]);
    expect(applyChange([sent], changed, { folder: 'archive' }, 'all')).toEqual([sent]);
    expect(applyChange([sent], changed, { folder: 'trash' }, 'sent')).toEqual([]);
  });

  it('sem a estrela, sai da lista de estrelas', () => {
    expect(applyChange([b], new Set([b]), { isStarred: false }, 'starred')).toEqual([]);
    expect(applyChange([b], new Set([b]), { isStarred: false }, 'inbox')).toHaveLength(1);
  });
});

describe('restoreRows', () => {
  it('devolve as que saíram à posição delas e desfaz as alteradas', () => {
    const changed = applyChange(rows, new Set([b]), { folder: 'trash' }, 'inbox');
    expect(restoreRows(changed, [b])).toEqual(rows);
    const read = applyChange(rows, new Set([a]), { isRead: true }, 'inbox');
    expect(restoreRows(read, [a])).toEqual(rows);
  });
});
