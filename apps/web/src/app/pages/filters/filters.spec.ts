import type { FilterRequest, MailboxRules } from '@andoriko/contracts';

import { createMessage, createRow, MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const urlOf = (path: string, id = MAILBOX.id) => `/api/mailboxes/${id}/${path}`;
const FILTER_ID = '019b4d5e-0004-7000-8000-000000000001';
const FILTER = {
  id: FILTER_ID,
  conditions: {
    from: ['loja.example.org', 'bia'],
    to: [],
    subject: ['promoção'],
    words: [],
    hasAttachment: true,
  },
  actions: { folder: 'archive', isRead: true, isStarred: false },
} as unknown as MailboxRules['filters'][number];

async function open(rules: Partial<MailboxRules> = {}) {
  const app = await openApp('/settings/appearance', SIGNED_IN, {
    mailboxes: [MAILBOX, OTHER_MAILBOX],
  });
  // A tela só fica pronta depois da resposta: sem ela, `settle` esperaria para sempre.
  void app.router.navigateByUrl('/settings/filters');
  const page = () => {
    const element = app.element.querySelector<HTMLElement>('app-filters');
    if (element === null) throw new Error('A página não abriu');
    return element;
  };
  const answer = async (current: Partial<MailboxRules> = rules, id = MAILBOX.id) => {
    await vi.waitFor(() => {
      app.http.expectOne(urlOf('rules', id)).flush({ filters: [], blockedSenders: [], ...current });
    });
    await app.settle();
  };
  const addTerm = async (field: number, text: string) => {
    const input = page().querySelectorAll<HTMLInputElement>('shy-chip-input input')[field];
    if (input === undefined) throw new Error('Campo não encontrado');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await app.settle();
  };
  const check = async (label: string) => {
    [...page().querySelectorAll('shy-checkbox')]
      .find((box) => box.textContent.includes(label))
      ?.querySelector('input')
      ?.click();
    await app.settle();
  };
  const press = async (label: string) => {
    page().querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
    await app.settle();
  };
  const send = async () => {
    page()
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await app.settle();
  };
  const text = () => page().textContent.replace(/\s+/g, ' ');
  await answer();
  return Object.assign(app, { answer, addTerm, check, press, send, text });
}

const PREVIEW = {
  matched: 3,
  changed: 2,
  examples: [{ id: createRow(1).id, sender: 'Loja', subject: '', receivedAt: 0 }],
};

describe('Filters', () => {
  it('diz em texto o que cada filtro procura e faz, por caixa', async () => {
    const app = await open({ filters: [FILTER], blockedSenders: ['example.org'] });
    expect(app.text()).toContain('De: loja.example.org ou bia · Assunto: promoção · Tem anexo');
    expect(app.text()).toContain('Arquivar e marcar como lida');
    expect(app.text()).toContain('example.org');
    app.element.querySelector<HTMLElement>('app-filters [role="combobox"]')?.click();
    await app.settle();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.textContent.includes(OTHER_MAILBOX.name))
      ?.click();
    await app.answer({}, OTHER_MAILBOX.id);
    expect(app.text()).toContain('Nenhum filtro nesta caixa');
  });

  it('só salva depois da prévia, e mudar algo pede outra', async () => {
    const app = await open();
    app.click('Novo filtro');
    await app.settle();
    await app.send();
    expect(app.text()).toContain('Preencha ao menos um campo');
    await app.addTerm(0, 'loja');
    expect(app.text()).toContain('Escolha o que fazer');
    await app.check('Marcar como lida');
    await app.send();
    const conditions = { from: ['loja'], to: [], subject: [], words: [], hasAttachment: false };
    const actions = { folder: null, isRead: true, isStarred: false };
    const seen = app.http.expectOne(urlOf('filter-preview'));
    expect(seen.request.body).toEqual({ conditions, actions } satisfies FilterRequest);
    seen.flush(PREVIEW);
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.text()).toContain('3 mensagens combinam, e 2 mudariam.');
    });
    expect(app.text()).toContain('Sem assunto');

    await app.check('Marcar com estrela');
    expect(app.text()).not.toContain('mudariam');
    await app.send();
    app.http.expectOne(urlOf('filter-preview')).flush(PREVIEW);
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.text()).toContain('mudariam');
    });
    await app.check('Mudar também as 2');
    await app.send();
    const created = app.http.expectOne({ method: 'POST', url: urlOf('filters') });
    expect(created.request.body).toEqual({ conditions, actions: { ...actions, isStarred: true } });
    created.flush({ id: FILTER_ID });
    // Uma mudança por vez, com a pasta sempre no fim.
    for (const change of [{ isRead: true }, { isStarred: true }]) {
      await vi.waitFor(() => {
        const request = app.http.expectOne('/api/messages/changes');
        expect(request.request.body).toEqual({ change, target: { filterId: FILTER_ID } });
        request.flush({ undo: [], hasMore: false });
      });
    }
    await app.answer({ filters: [FILTER] });
    expect(document.body.textContent).toContain('Filtro salvo e aplicado');
  });

  it('um item que não acharia nada fica marcado e não passa', async () => {
    const app = await open();
    app.click('Novo filtro');
    await app.settle();
    await app.addTerm(2, '--');
    await app.check('Marcar como lida');
    await app.send();
    expect(app.text()).toContain('sem itens inválidos');
    app.http.expectNone(urlOf('filter-preview'));
  });

  it('remover pode ser desfeito', async () => {
    const app = await open({ filters: [FILTER] });
    await app.press('Remover o filtro De: loja.example.org ou bia · Assunto: promoção · Tem anexo');
    app.http.expectOne({ method: 'DELETE', url: urlOf(`filters/${FILTER_ID}`) }).flush(null);
    await app.answer({});
    [...document.querySelectorAll('button')]
      .find((button) => button.textContent.trim() === 'Desfazer')
      ?.click();
    await vi.waitFor(() => {
      const request = app.http.expectOne({ method: 'POST', url: urlOf('filters') });
      const { conditions, actions } = FILTER;
      expect(request.request.body).toEqual({ conditions, actions });
      request.flush({ id: FILTER_ID });
    });
    await app.answer({ filters: [FILTER] });
    expect(app.text()).toContain('promoção');
  });

  it('bloqueia um domínio, recusa o que não é um e avisa do limite', async () => {
    const app = await open();
    const field = 'app-filters form input';
    app.type(field, 'com');
    await app.send();
    expect(app.text()).toContain('Digite um endereço ou um domínio');
    app.type(field, ' Example.org ');
    await app.send();
    const request = app.http.expectOne({ method: 'PUT', url: urlOf('blocked-senders') });
    expect(request.request.body).toEqual({ sender: 'example.org', isBlocked: true });
    request.flush(
      { error: { code: 'limit_reached', message: 'x' } },
      { status: 409, statusText: 'Conflict' },
    );
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.text()).toContain('chegou ao limite');
    });
  });
});

it('bloqueia o remetente pela mensagem', async () => {
  const message = createMessage(1);
  const app = await openApp(`/?thread=${message.threadId}`, SIGNED_IN, {
    mailboxes: [MAILBOX],
    list: () => ({ messages: [createRow(1)], nextCursor: null }),
    thread: () => ({ messages: [message], isTruncated: false }),
    body: () => ({ text: 'Oi', html: null, isTruncated: false }),
  });
  await app.settle();
  app.click('Detalhes');
  await app.settle();
  app.click('Bloquear remetente');
  const request = app.http.expectOne({ method: 'PUT', url: urlOf('blocked-senders') });
  expect(request.request.body).toEqual({ sender: 'bia@example.org', isBlocked: true });
  request.flush(null);
  await vi.waitFor(async () => {
    await app.settle();
    expect(document.body.textContent).toContain('bia@example.org bloqueado');
  });
});
