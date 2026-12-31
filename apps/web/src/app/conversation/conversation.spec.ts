import { TestBed } from '@angular/core/testing';
import type { DraftId, Message, MessageBody, PictureId } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { createMessage, createRow, MAILBOX } from '../../testing/mail';
import { openApp, SIGNED_IN, type OpenedApp } from '../../testing/open-app';
import { Composer } from '../compose/composer';

const CHANGES = { method: 'POST', url: '/api/messages/changes' };
const ROW = createRow(1, { unreadCount: 1 });
const URL = `/?thread=${ROW.threadId}`;
const REMOTE = '<p>Oi</p><img src="https://example.net/a.png">';

function createBody(changes: Partial<MessageBody> = {}): MessageBody {
  return { text: 'Olá', html: null, isTruncated: false, ...changes };
}

interface Options {
  body?: MessageBody;
  url?: string;
  image?: OpenedApp['image'];
}

function openWith(messages: Message[], { body = createBody(), url = URL, image }: Options = {}) {
  return openApp(url, SIGNED_IN, {
    mailboxes: [MAILBOX],
    list: () => ({ messages: [ROW], nextCursor: null }),
    thread: () => ({ messages, isTruncated: false }),
    body: () => body,
    image: image ?? (() => new Blob(['x'], { type: 'image/png' })),
  });
}

function conversation(app: OpenedApp): HTMLElement {
  const element = app.element.querySelector<HTMLElement>('app-conversation');
  if (element === null) throw new Error('A conversa não está aberta');
  return element;
}

function hasButton(app: OpenedApp, text: string): boolean {
  return [...conversation(app).querySelectorAll('button')].some((button) =>
    button.textContent.includes(text),
  );
}

describe('Conversation', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismissAll();
  });

  it('abre pela lista, marca como lida sem aviso e fecha', async () => {
    const app = await openWith([createMessage(1, { isRead: false })], { url: '/' });
    app.element.querySelector<HTMLElement>('[role="row"]')?.click();
    await vi.waitFor(() => {
      expect(app.router.url).toBe(URL);
    });
    // O pedido de mudança fica pendente até a resposta abaixo.
    const request = await vi.waitFor(() => {
      TestBed.tick();
      app.http
        .match(({ url }) => url === `/api/threads/${ROW.threadId}`)
        .forEach((pending) => {
          pending.flush({ messages: [createMessage(1, { isRead: false })], isTruncated: false });
        });
      return app.http.expectOne(CHANGES);
    });
    expect(request.request.body).toEqual({
      change: { isRead: true },
      target: { messageIds: [createMessage(1).id] },
    });
    request.flush({ undo: [], hasMore: false });
    await app.settle();
    expect(app.element.querySelector('app-message-line.unread')).toBeNull();
    expect(app.element.querySelector('app-message-line.open')).not.toBeNull();
    expect(document.querySelector('shy-snackbar-outlet')?.textContent ?? '').not.toContain('lida');
    expect(conversation(app).textContent).toContain('Olá');

    conversation(app).querySelector<HTMLElement>('[aria-label="Fechar conversa"]')?.click();
    await app.settle();
    expect(app.router.url).toBe('/');
    expect(app.element.querySelector('app-conversation')).toBeNull();
  });

  it('mostra a foto de quem enviou, e as iniciais de quem não tem', async () => {
    const senderPicture = '019b4d5e-0004-7000-8000-000000000001' as PictureId;
    const app = await openWith([createMessage(1), createMessage(2, { senderPicture })]);
    const [none, some] = conversation(app).querySelectorAll('shy-avatar');
    expect(none?.querySelector('img')).toBeNull();
    expect(none?.textContent).toContain('B');
    expect(some?.querySelector('img')?.getAttribute('src')).toBe(`/api/pictures/${senderPicture}`);
  });

  it('abre só a última e lê o corpo das outras quando a pessoa pede', async () => {
    const app = await openWith([createMessage(1), createMessage(2)]);
    const toggles = () => [
      ...conversation(app).querySelectorAll<HTMLElement>('app-message-view .toggle'),
    ];
    expect(toggles().map((toggle) => toggle.getAttribute('aria-expanded'))).toEqual([
      'false',
      'true',
    ]);
    expect(conversation(app).querySelectorAll('div.text')).toHaveLength(1);
    toggles()[0]?.click();
    await app.settle();
    expect(conversation(app).querySelectorAll('div.text')).toHaveLength(2);
  });

  it('arquiva a conversa aberta e volta à lista', async () => {
    const app = await openWith([createMessage(1)]);
    app.click('Arquivar');
    const request = app.http.expectOne(CHANGES);
    expect(request.request.body).toEqual({
      change: { folder: 'archive' },
      target: { threadIds: [ROW.threadId], view: 'inbox' },
    });
    request.flush({ undo: [], hasMore: false });
    await app.settle();
    expect(app.element.querySelector('app-conversation')).toBeNull();
    expect(app.element.querySelector('app-message-line')).toBeNull();
  });

  it('avisa quando a conversa não existe', async () => {
    const app = await openApp(URL, SIGNED_IN, { mailboxes: [MAILBOX] });
    expect(conversation(app).textContent).toContain('Conversa não encontrada');
  });

  it('não pede imagem de fora sem permissão', async () => {
    const image = vi.fn<OpenedApp['image']>(() => new Blob(['x'], { type: 'image/png' }));
    const app = await openWith([createMessage(1)], { body: createBody({ html: REMOTE }), image });
    expect(image).not.toHaveBeenCalled();
    const frame = conversation(app).querySelector('iframe');
    expect(frame?.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(frame?.srcdoc).toContain("default-src 'none'");
    expect(frame?.srcdoc).not.toContain('example.net');

    app.click('Mostrar imagens');
    await app.settle();
    expect(image.mock.lastCall?.[0].urlWithParams).toBe(
      `/api/messages/${createMessage(1).id}/remote-image`,
    );
    expect(image.mock.lastCall?.[0].body).toEqual({ url: 'https://example.net/a.png' });
  });

  it('confia no remetente só com DMARC aprovado', async () => {
    const app = await openWith([createMessage(1)], { body: createBody({ html: REMOTE }) });
    app.click('Sempre mostrar de bia@example.org');
    app.http
      .expectOne({ method: 'PUT', url: `/api/messages/${createMessage(1).id}/trusted-sender` })
      .flush(null, { status: 204, statusText: 'OK' });
    await app.settle();
    expect(hasButton(app, 'Parar de mostrar')).toBe(true);
  });

  it.each(['none', 'fail'] as const)('sem DMARC (%s), não oferece confiar', async (dmarc) => {
    const app = await openWith(
      [createMessage(1, { authentication: { spf: 'pass', dkim: 'none', dmarc } })],
      { body: createBody({ html: REMOTE }) },
    );
    expect(hasButton(app, 'Mostrar imagens')).toBe(true);
    expect(hasButton(app, 'Sempre mostrar')).toBe(false);
    expect(conversation(app).textContent.includes('pode ser falsa')).toBe(dmarc === 'fail');
  });

  it('no spam, diz por quê', async () => {
    const spam = createMessage(1, { folder: 'spam', spamReasons: ['sender', 'unverified'] });
    const app = await openWith([spam], { url: `/spam?thread=${ROW.threadId}` });
    expect(conversation(app).textContent).toContain('Outra mensagem deste remetente');
    expect(conversation(app).textContent).toContain('Não dá para confirmar quem enviou');
  });

  it('no spam por escolha de alguém, também diz', async () => {
    const app = await openWith([createMessage(1, { folder: 'spam' })], {
      url: `/spam?thread=${ROW.threadId}`,
    });
    expect(conversation(app).textContent).toContain('Alguém com acesso à caixa marcou');
  });

  it('no spam, pergunta mesmo com o remetente liberado', async () => {
    const image = vi.fn<OpenedApp['image']>();
    const app = await openWith([createMessage(1, { folder: 'spam', isSenderTrusted: true })], {
      body: createBody({ html: REMOTE }),
      image,
    });
    expect(image).not.toHaveBeenCalled();
    expect(hasButton(app, 'Mostrar imagens')).toBe(true);
  });

  it('carrega a imagem que veio na mensagem e a lista entre os anexos', async () => {
    const image = vi.fn<OpenedApp['image']>(() => new Blob(['x'], { type: 'image/png' }));
    const file = { contentType: 'image/png', isInline: true, isRisky: false, size: 5_000 };
    const app = await openWith(
      [
        createMessage(1, {
          attachments: [
            { ...file, position: 0, fileName: 'foto.png', contentId: 'foto@example.org' },
            {
              ...file,
              ...{ position: 1, fileName: 'nota.exe', contentId: null, isRisky: true },
              contentType: 'application/x-msdownload',
            },
          ],
        }),
      ],
      { body: createBody({ html: '<img src="cid:foto@example.org">' }), image },
    );
    expect(image.mock.calls.map(([request]) => request.url)).toEqual([
      `/api/messages/${createMessage(1).id}/attachments/0`,
    ]);
    const files = [...conversation(app).querySelectorAll('.file')];
    expect(files.map((item) => item.getAttribute('aria-label'))).toEqual([
      'Baixar foto.png',
      'Baixar nota.exe',
    ]);
    expect(files[1]?.textContent).toContain('Pode executar algo');
  });

  it('mostra o texto como texto e recolhe a citação', async () => {
    const app = await openWith([createMessage(1)], {
      body: createBody({
        text: '<b>Sim</b> https://example.com.\n\nEm 1/1, Ana escreveu:\n> Vamos?',
      }),
    });
    expect(conversation(app).querySelector('div.text')?.textContent).toContain('<b>Sim</b>');
    expect(conversation(app).querySelector('div.text a')?.getAttribute('href')).toBe(
      'https://example.com',
    );
    expect(conversation(app).textContent).not.toContain('Vamos?');
    app.click('Mostrar texto citado');
    await app.settle();
    expect(conversation(app).textContent).toContain('Vamos?');
  });

  it('oferece o original quando não deu para ler', async () => {
    const app = await openWith([createMessage(1, { isUnreadable: true })]);
    const link = conversation(app).querySelector('shy-alert a');
    expect(link?.getAttribute('href')).toBe(`/api/messages/${createMessage(1).id}/original`);
  });

  it('na enviada, mostra a cópia oculta, sem autenticação nem original', async () => {
    const app = await openWith([
      createMessage(1, {
        folder: 'sent',
        outgoing: { status: 'sent', sendAt: 0, failure: null, draftId: null },
        recipients: [{ kind: 'bcc', name: '', address: 'oculta@example.org', delivery: null }],
      }),
    ]);
    expect(conversation(app).textContent).toContain('para oculta@example.org (Cco)');
    app.click('Detalhes');
    await app.settle();
    const text = conversation(app).textContent;
    expect(text).toContain('oculta@example.org');
    for (const absent of [
      'DMARC',
      'Não verificado',
      'Baixar original',
      'Recebida em',
      'Enviando',
    ]) {
      expect(text).not.toContain(absent);
    }
  });

  it.each([
    ['scheduled', null, 'Enviando'],
    ['scheduled', 'limit_reached', 'Vamos tentar de novo'],
    ['failed', 'recipient_refused', 'um dos destinatários foi recusado'],
    ['unknown', null, 'Não sabemos se esta mensagem saiu'],
  ] as const)('diz como está o envio: %s, %s', async (status, failure, text) => {
    const outgoing = { status, failure, sendAt: 0, draftId: null };
    // A primeira fica fechada, e mesmo assim o aviso aparece.
    const app = await openWith([createMessage(1, { folder: 'sent', outgoing }), createMessage(2)]);
    expect(conversation(app).textContent).toContain(text);
  });

  describe('mensagem que não saiu', () => {
    const draftId = '019b4d5e-0004-7000-8000-000000000001' as DraftId;
    const failed = { status: 'failed', failure: 'rejected', sendAt: 0, draftId } as const;
    const waiting = { status: 'scheduled', failure: null, sendAt: 0, draftId } as const;

    it.each([
      [
        'agendada',
        { folder: 'scheduled', outgoing: waiting },
        ['Enviar agora', 'Cancelar e editar'],
      ],
      ['com falha', { folder: 'sent', outgoing: failed }, ['Enviar de novo', 'Editar']],
      [
        'em dúvida',
        { folder: 'sent', outgoing: { ...failed, status: 'unknown', failure: null } },
        ['Enviar de novo'],
      ],
      ['no prazo de desfazer', { folder: 'sent', outgoing: waiting }, []],
      ['de outra pessoa', { folder: 'sent', outgoing: { ...failed, draftId: null } }, []],
    ] as const)('%s: oferece só o que dá para fazer', async (_, message, expected) => {
      const app = await openWith([createMessage(1, message)]);
      const all = ['Enviar agora', 'Enviar de novo', 'Cancelar e editar', 'Editar'];
      const texts = [...conversation(app).querySelectorAll('button')].map((button) =>
        button.textContent.trim(),
      );
      expect(texts.filter((text) => all.includes(text))).toEqual(expected);
    });

    it('envia de novo e lê a conversa outra vez', async () => {
      const message = createMessage(1, { folder: 'sent', outgoing: failed });
      const app = await openWith([message]);
      app.thread = () => ({
        messages: [{ ...message, outgoing: { ...waiting, draftId } }],
        isTruncated: false,
      });
      app.click('Enviar de novo');
      const url = `/api/outbox/${message.id}/send`;
      app.http.expectOne({ method: 'POST', url }).flush(null, { status: 204, statusText: 'Ok' });
      await app.settle();
      expect(conversation(app).textContent).not.toContain('Não foi enviada');
    });

    it('editar a única mensagem fecha a conversa', async () => {
      const composer = { reopen: vi.fn().mockResolvedValue(true) };
      const message = createMessage(1, { folder: 'sent', outgoing: failed });
      const app = await openWith([message]);
      vi.spyOn(TestBed.inject(Composer), 'reopen').mockImplementation(composer.reopen);
      app.click('Editar');
      await vi.waitFor(() => {
        expect(app.router.url).toBe('/');
      });
      expect(composer.reopen).toHaveBeenCalledWith(message.id, draftId);
    });
  });

  it('mostra a entrega de cada pessoa e avisa quando não chegou', async () => {
    const person = { kind: 'to', name: '' } as const;
    const app = await openWith([
      createMessage(1, {
        folder: 'sent',
        outgoing: { status: 'sent', sendAt: 0, failure: null, draftId: null },
        recipients: [
          { ...person, address: 'a@x.org', delivery: { status: 'delivered', detail: '250 OK' } },
          { ...person, address: 'b@x.org', delivery: { status: 'bounced', detail: '550 5.1.1' } },
        ],
      }),
    ]);
    expect(conversation(app).textContent).toContain('Não chegou a b@x.org.');
    app.click('Detalhes');
    await app.settle();
    const text = conversation(app).textContent;
    expect(text).toContain('a@x.org: entregue');
    expect(text).toContain('b@x.org: devolvida (550 5.1.1)');
  });

  it('mostra a resposta que chega sem dar como lida, até a pessoa abrir', async () => {
    const messages = [createMessage(1)];
    const app = await openWith(messages);
    messages.push(createMessage(2, { isRead: false, from: { name: 'Caio', address: 'c@x.org' } }));
    app.socket.open();
    await vi.waitFor(async () => {
      await app.settle();
      expect(conversation(app).querySelectorAll('app-message-view')).toHaveLength(2);
    });
    expect(conversation(app).textContent).toContain('Nova');
    app.http.expectNone(CHANGES);

    app.click('Caio');
    const request = app.http.expectOne(CHANGES);
    expect(request.request.body).toMatchObject({ target: { messageIds: [messages[1]?.id] } });
    request.flush({ undo: [], hasMore: false });
    await app.settle();
    expect(conversation(app).textContent).not.toContain('Nova');
  });

  describe('responder', () => {
    const FILE = {
      ...{ position: 0, fileName: 'nota.pdf', contentType: 'application/pdf', contentId: null },
      ...{ isInline: false, isRisky: false, size: 2_048 },
    };

    async function answer(app: OpenedApp, text: string): Promise<HTMLElement> {
      app.click(text);
      return vi.waitFor(async () => {
        await app.settle();
        const panel = app.element.querySelector<HTMLElement>('app-composer-panel');
        if (panel === null) throw new Error('O painel não abriu');
        return panel;
      });
    }

    it('abre a resposta com o destinatário e mostra a citação', async () => {
      const app = await openWith([createMessage(1)]);
      expect(hasButton(app, 'Responder a todos')).toBe(false);
      const panel = await answer(app, 'Responder');
      expect(panel.querySelector('h2')?.textContent).toBe('Resposta');
      expect(panel.textContent).toContain('Bia');
      expect(panel.querySelector('app-quoted-message')).toBeNull();
      app.click('Mostrar texto citado');
      await app.settle();
      const quote = panel.querySelector('app-quoted-message');
      expect(quote?.textContent).toContain('escreveu:');
      expect(quote?.textContent).toContain('Olá');

      app.click('Remover texto citado');
      await app.settle();
      expect(panel.querySelector('.quote')).toBeNull();
      expect(TestBed.inject(Composer).content()?.source?.hasQuote).toBe(false);
    });

    it('encaminha com os anexos, que podem ser tirados', async () => {
      const app = await openWith([createMessage(1, { attachments: [FILE] })]);
      const panel = await answer(app, 'Encaminhar');
      expect(panel.querySelector('.files')?.textContent).toContain('nota.pdf');
      panel.querySelector<HTMLElement>('[aria-label="Remover nota.pdf"]')?.click();
      await app.settle();
      expect(panel.querySelector('.files')).toBeNull();
    });

    it('a tecla R responde à última mensagem', async () => {
      const app = await openWith([createMessage(1), createMessage(2)]);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
      await app.settle();
      expect(TestBed.inject(Composer).content()?.source?.messageId).toBe(createMessage(2).id);
    });
  });
});
