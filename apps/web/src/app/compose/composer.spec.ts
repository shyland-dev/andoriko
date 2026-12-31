import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  MAX_ATTACHMENTS_SIZE,
  MAX_SHARED_FILE_SIZE,
  type DraftAttachment,
  type DraftContent,
  type DraftId,
  type Mailbox,
  type MessageId,
} from '@andoriko/contracts';
import { DialogService, SnackbarService } from '@shyland-dev/ui';

import { createMessage, MAILBOX } from '../../testing/mail';
import { I18n } from '../i18n/i18n';
import { Mailboxes } from '../mail/mailboxes';
import { Composer } from './composer';
import { DraftApi } from './draft-api';

const SAVED = '019b4d5e-0001-7000-8000-000000000001' as DraftId;
const MESSAGE = '019b4d5e-0002-7000-8000-000000000001' as MessageId;
const TO = { kind: 'to', name: '', address: 'rafael@example.org' } as const;
const CONTENT: DraftContent = {
  from: 'ana@example.com',
  recipients: [TO],
  subject: 'Viagem',
  body: [],
  source: null,
  hasSignature: true,
};

function refuse(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { error: { code, message: 'Recusado' } } });
}

const createFile = (name: string, size = 1) => {
  const file = new File(['a'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const toAttachment = (id: DraftAttachment['id'], { name, type, size }: File, isInline = false) => ({
  id,
  fileName: name,
  contentType: type,
  size,
  isInline,
  isShared: false,
});

const settle = () => vi.advanceTimersByTimeAsync(0);

function setUp() {
  const api = {
    read: vi.fn<DraftApi['read']>((id) =>
      Promise.resolve({
        id,
        revision: 3,
        content: CONTENT,
        attachments: [],
        sourceAttachments: [],
        updatedAt: 0,
      }),
    ),
    save: vi.fn<DraftApi['save']>((...[, { revision }]) => Promise.resolve(revision + 1)),
    remove: vi.fn<DraftApi['remove']>().mockResolvedValue(),
    attach: vi.fn<DraftApi['attach']>((_, { id, file, isInline }) =>
      Promise.resolve(toAttachment(id, file, isInline)),
    ),
    detach: vi.fn<DraftApi['detach']>().mockResolvedValue(),
    copyAttachments: vi.fn<DraftApi['copyAttachments']>().mockResolvedValue([]),
    send: vi.fn<DraftApi['send']>().mockResolvedValue(MESSAGE),
    undoSend: vi.fn<DraftApi['undoSend']>().mockResolvedValue(),
    sendNow: vi.fn<DraftApi['sendNow']>().mockResolvedValue(),
  };
  let answer: (value: string) => void = () => undefined;
  const snackbar = {
    show: vi.fn(),
    undo: vi.fn(
      () =>
        new Promise<string>((resolve) => {
          answer = resolve;
        }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DraftApi, useValue: api },
      { provide: SnackbarService, useValue: snackbar },
    ],
  });
  void TestBed.inject(I18n).setLocale('pt-BR');
  return {
    api,
    snackbar,
    composer: TestBed.inject(Composer),
    answer: async (value: 'undo' | 'timeout') => {
      answer(value);
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

function leavePage(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return !event.defaultPrevented;
}

describe('Composer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('salva depois de uma pausa e segue da revisão gravada', async () => {
    const { api, composer } = setUp();
    composer.write();
    composer.update({ subject: 'V' });
    composer.update({ subject: 'Vi' });
    await vi.advanceTimersByTimeAsync(1_000);
    composer.update({ subject: 'Via' });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(
      api.save.mock.calls.map(([, { revision, content }]) => [revision, content.subject]),
    ).toEqual([
      [0, 'Vi'],
      [1, 'Via'],
    ]);
    expect(composer.status()).toBe('saved');
  });

  it('o que muda durante uma gravação espera ela terminar', async () => {
    const { api, composer } = setUp();
    let finish: (revision: number) => void = () => undefined;
    api.save.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    composer.write();
    composer.update({ subject: 'Um' });
    await vi.advanceTimersByTimeAsync(1_000);
    composer.update({ subject: 'Dois' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.save).toHaveBeenCalledTimes(1);

    finish(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.save).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ revision: 1 }),
    );
  });

  it('avisa antes de fechar a aba enquanto falta salvar, e salva ao esconder a aba', async () => {
    const { api, composer } = setUp();
    composer.write();
    expect(leavePage()).toBe(true);
    composer.update({ subject: 'Viagem' });
    expect(leavePage()).toBe(false);

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    visibility.mockRestore();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(leavePage()).toBe(true);
  });

  it('sem conexão, não fecha e tenta de novo sozinho', async () => {
    const { api, composer } = setUp();
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    composer.write();
    composer.update({ subject: 'Viagem' });
    expect(await composer.close()).toBe(false);
    expect([composer.isOpen(), composer.status()]).toEqual([true, 'failed']);

    await vi.advanceTimersByTimeAsync(6_000);
    expect(composer.status()).toBe('saved');
    expect(await composer.close()).toBe(true);
  });

  it('fechar sem escrever nada não deixa rascunho', async () => {
    const { api, composer } = setUp();
    composer.write();
    composer.setDefaultFrom('ana@example.com');
    await composer.close();
    expect(api.save).not.toHaveBeenCalled();

    composer.write();
    composer.update({ subject: 'V' });
    await vi.advanceTimersByTimeAsync(1_000);
    composer.update({ subject: '' });
    await composer.close();
    expect(api.remove).toHaveBeenCalledTimes(1);
  });

  it('outra aba salvou: para de gravar até a pessoa escolher', async () => {
    const { api, composer } = setUp();
    await composer.open(SAVED);
    api.save.mockRejectedValueOnce(refuse(409, 'draft_changed'));
    composer.update({ subject: 'Meu' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.save).toHaveBeenCalledTimes(1);
    expect([composer.conflict(), await composer.close()]).toEqual(['changed', false]);

    await composer.keepMine();
    await vi.advanceTimersByTimeAsync(0);
    const [id, request] = api.save.mock.lastCall ?? [];
    expect(id).not.toBe(SAVED);
    expect(request).toMatchObject({ revision: 0, content: { subject: 'Meu' } });
    expect(composer.conflict()).toBeUndefined();
  });

  it('pode ficar com o que a outra aba salvou', async () => {
    const { api, composer } = setUp();
    await composer.open(SAVED);
    const session = composer.session();
    api.save.mockRejectedValueOnce(refuse(409, 'draft_changed'));
    composer.update({ subject: 'Meu' });
    await vi.advanceTimersByTimeAsync(1_000);
    await composer.useOther();
    expect(composer.content()?.subject).toBe('Viagem');
    expect(composer.session()).toBeGreaterThan(session);
    expect(leavePage()).toBe(true);
  });

  it('salva, envia a revisão gravada e desfazer reabre a mensagem', async () => {
    const { api, composer, answer } = setUp();
    await composer.open(SAVED);
    composer.update({ subject: 'Viagem de abril' });
    const sending = composer.send();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.send).toHaveBeenCalledWith(SAVED, { revision: 4, filesHeading: '' });
    expect(composer.isOpen()).toBe(false);

    await answer('undo');
    await sending;
    expect(api.undoSend).toHaveBeenCalledWith(MESSAGE);
    expect(composer.isOpen()).toBe(true);
  });

  it('agenda para a hora escolhida, e a validade dos links conta dela', async () => {
    const { api, composer, snackbar } = setUp();
    api.attach.mockImplementation((_, { id, file, isShared }) =>
      Promise.resolve({ ...toAttachment(id, file), isShared }),
    );
    await composer.open(SAVED);
    composer.attach([createFile('video.mov', MAX_ATTACHMENTS_SIZE + 1)]);
    await settle();
    const sendAt = new Date(2030, 0, 1, 8);
    void composer.send(sendAt);
    await settle();
    const request = api.send.mock.lastCall?.[1];
    expect(request?.sendAt).toBe(sendAt.getTime());
    expect(request?.filesHeading).toContain('31 de janeiro de 2030');
    expect(snackbar.undo).toHaveBeenCalledWith(
      expect.stringMatching(/^Agendada para .*1 de jan.* de 2030, 08:00$/),
      expect.anything(),
    );
  });

  it('cancelar um envio abre o rascunho, e tarde demais só avisa', async () => {
    const { api, composer, snackbar } = setUp();
    expect(await composer.reopen(MESSAGE, SAVED)).toBe(true);
    expect(composer.content()).toEqual(CONTENT);
    await composer.close();

    api.undoSend.mockRejectedValueOnce(refuse(409, 'already_sent'));
    expect(await composer.reopen(MESSAGE, SAVED)).toBe(false);
    expect(composer.isOpen()).toBe(false);
    expect(snackbar.show).toHaveBeenCalledWith('A mensagem já saiu.', { intent: 'danger' });
  });

  it('desfazer tarde demais diz que a mensagem já saiu', async () => {
    const { api, composer, snackbar, answer } = setUp();
    api.undoSend.mockRejectedValueOnce(refuse(409, 'already_sent'));
    await composer.open(SAVED);
    void composer.send();
    await vi.advanceTimersByTimeAsync(0);
    await answer('undo');
    expect(composer.isOpen()).toBe(false);
    expect(snackbar.show).toHaveBeenCalledWith(expect.any(String), { intent: 'danger' });
  });

  it('não envia sem destinatário, com endereço inválido ou sem conseguir salvar', async () => {
    const { api, composer } = setUp();
    composer.write();
    composer.update({ subject: 'Viagem' });
    await composer.send();
    const missing = composer.error();
    composer.update({ recipients: [{ ...TO, address: 'rafael' }] });
    await composer.send();
    const invalid = composer.error();
    api.save.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    composer.update({ recipients: [TO] });
    await composer.send();

    expect(new Set([missing, invalid, composer.error(), undefined]).size).toBe(4);
    expect(api.send).not.toHaveBeenCalled();
    expect([composer.isOpen(), composer.isSending()]).toEqual([true, false]);
  });

  it('uma recusa do servidor mantém a mensagem aberta com o motivo', async () => {
    const { api, composer } = setUp();
    api.send.mockRejectedValueOnce(refuse(403, 'sender_not_allowed'));
    await composer.open(SAVED);
    await composer.send();
    expect([composer.isOpen(), composer.isSending()]).toEqual([true, false]);
    expect(composer.error()).toBeDefined();
  });

  it.each([true, false])(
    'quem devolveu ou reclamou: pergunta antes, e a resposta %s vale',
    async (isAccepted) => {
      const { api, composer } = setUp();
      const confirm = vi
        .spyOn(TestBed.inject(DialogService), 'confirm')
        .mockResolvedValue(isAccepted);
      const suppressed = [
        { address: 'rafael@example.org', reason: 'bounced' },
        { address: 'lia@example.org', reason: 'complained' },
      ];
      const error = { code: 'recipients_suppressed', message: 'Recusado', suppressed };
      api.send.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { error } }));
      await composer.open(SAVED);
      void composer.send();
      await vi.advanceTimersByTimeAsync(0);
      const message = confirm.mock.lastCall?.[0].message;
      expect(message).toContain('para rafael@example.org já foi devolvida');
      expect(message).toContain('lia@example.org já marcou');
      expect(composer.error()).toBeUndefined();
      expect([composer.isOpen(), composer.isSending()]).toEqual([!isAccepted, false]);
      expect(api.send).toHaveBeenCalledTimes(isAccepted ? 2 : 1);
      if (isAccepted) expect(api.send.mock.lastCall?.[1]).toMatchObject({ ignoreSuppressed: true });
    },
  );

  it('excluir só apaga do servidor quando o prazo de desfazer acaba', async () => {
    const { api, composer, answer } = setUp();
    void composer.discardSaved(SAVED);
    await vi.advanceTimersByTimeAsync(0);
    expect([composer.hidden().has(SAVED), api.remove.mock.calls.length]).toEqual([true, 0]);
    await answer('undo');
    expect([composer.hidden().has(SAVED), api.remove.mock.calls.length]).toEqual([false, 0]);

    void composer.discardSaved(SAVED);
    await vi.advanceTimersByTimeAsync(0);
    await answer('timeout');
    expect(api.remove).toHaveBeenCalledWith(SAVED);
  });

  it('desfazer a exclusão devolve até o que não tinha sido salvo', async () => {
    const { api, composer, answer } = setUp();
    composer.write();
    composer.update({ subject: 'Viagem' });
    void composer.discard();
    await vi.advanceTimersByTimeAsync(0);
    expect(composer.isOpen()).toBe(false);
    await answer('undo');
    expect(composer.content()?.subject).toBe('Viagem');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  describe('responder', () => {
    const answer = async (composer: Composer, all: readonly Mailbox[] | undefined = [MAILBOX]) => {
      const mailboxes = TestBed.inject(Mailboxes);
      vi.spyOn(mailboxes, 'all').mockReturnValue(all);
      vi.spyOn(mailboxes, 'refresh').mockResolvedValue();
      await composer.answer('reply', createMessage(1));
    };

    it('abrir e fechar sem escrever não deixa rascunho', async () => {
      const { api, composer } = setUp();
      await answer(composer);
      expect(composer.content()).toMatchObject({
        from: 'ana@example.com',
        recipients: [{ kind: 'to', address: 'bia@example.org' }],
        subject: 'Re: Assunto 1',
      });
      expect(await composer.close()).toBe(true);
      expect(api.save).not.toHaveBeenCalled();
    });

    it('sem mudar nada, salva antes de enviar', async () => {
      const { api, composer } = setUp();
      await answer(composer);
      void composer.send();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.save).toHaveBeenCalledTimes(1);
      expect(api.send).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        revision: 1,
        filesHeading: '',
      });
    });

    it('guarda o que estava aberto', async () => {
      const { api, composer } = setUp();
      composer.write();
      composer.update({ subject: 'Viagem' });
      await answer(composer);
      expect(api.save).toHaveBeenCalledTimes(1);
      expect(composer.content()?.subject).toBe('Re: Assunto 1');
    });

    it('sem saber os endereços da pessoa, avisa e não abre', async () => {
      const { composer, snackbar } = setUp();
      vi.spyOn(TestBed.inject(Mailboxes), 'refresh').mockResolvedValue();
      await composer.answer('replyAll', createMessage(1));
      expect(composer.isOpen()).toBe(false);
      expect(snackbar.show).toHaveBeenCalledOnce();
    });
  });

  describe('anexos', () => {
    it('salva o rascunho vazio antes de subir, e ele não some ao fechar', async () => {
      const { api, composer } = setUp();
      composer.write();
      composer.attach([createFile('a.pdf')]);
      expect(composer.uploads()).toHaveLength(1);
      await settle();
      expect(api.save).toHaveBeenCalledBefore(api.attach);
      expect(composer.uploads()).toEqual([]);
      expect(composer.attachments().map(({ fileName }) => fileName)).toEqual(['a.pdf']);

      await composer.close();
      expect(api.remove).not.toHaveBeenCalled();
    });

    it('o que passa do limite da mensagem vai como link, com a validade no texto', async () => {
      const { api, composer } = setUp();
      api.attach.mockImplementation((_, { id, file, isShared }) =>
        Promise.resolve({ ...toAttachment(id, file), isShared }),
      );
      composer.write();
      composer.update({ recipients: [TO] });
      composer.attach([
        createFile('video.mov', MAX_ATTACHMENTS_SIZE + 1),
        createFile('a.pdf', MAX_ATTACHMENTS_SIZE),
      ]);
      await settle();
      expect(composer.attachments().map(({ isShared }) => isShared)).toEqual([true, false]);
      const sending = composer.send();
      await settle();
      expect(api.send.mock.lastCall?.[1].filesHeading).toMatch(/^Arquivos por link, .*\d{4}/);
      void sending;
    });

    it('não passa do limite do link nem do corpo, e diz qual arquivo não coube', async () => {
      const { api, composer } = setUp();
      composer.write();
      composer.attach([createFile('a.pdf'), createFile('b.pdf', MAX_SHARED_FILE_SIZE + 1)]);
      await settle();
      expect(api.attach).toHaveBeenCalledTimes(1);
      expect(composer.fileError()).toContain('b.pdf');
      expect(composer.fileError()).not.toContain('a.pdf');

      composer.attach([createFile('c.png', MAX_ATTACHMENTS_SIZE + 1)], true);
      expect(composer.fileError()).toContain('c.png');
      expect(api.attach).toHaveBeenCalledTimes(1);
    });

    it('uma imagem tirada do corpo dá lugar a outro arquivo', async () => {
      const { api, composer } = setUp();
      composer.write();
      const [image] = composer.attach([createFile('a.png', MAX_ATTACHMENTS_SIZE)], true);
      await settle();
      composer.attach([createFile('b.pdf')]);
      await settle();
      expect(api.detach).toHaveBeenCalledWith(expect.anything(), image);
      expect(composer.attachments().map(({ fileName }) => fileName)).toEqual(['b.pdf']);
    });

    it('não envia enquanto um arquivo sobe, nem se ele falhou', async () => {
      const { api, composer } = setUp();
      let fail: (cause: unknown) => void = () => undefined;
      api.attach.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        }),
      );
      composer.write();
      composer.update({ recipients: [TO] });
      const [id] = composer.attach([createFile('a.pdf')]);
      await settle();
      expect(leavePage()).toBe(false);
      await composer.send();
      expect(composer.error()).toContain('subindo');

      fail(refuse(500, 'unknown'));
      await settle();
      await composer.send();
      expect(composer.error()).toContain('não subiu');
      expect(api.send).not.toHaveBeenCalled();

      if (id !== undefined) composer.retryUpload(id);
      await settle();
      expect(api.attach.mock.lastCall?.[1].id).toBe(id);
      const sending = composer.send();
      await settle();
      expect(api.send).toHaveBeenCalledTimes(1);
      void sending;
    });

    it('remover durante o envio apaga o que já tiver chegado', async () => {
      const { api, composer } = setUp();
      let finish: (file: DraftAttachment) => void = () => undefined;
      api.attach.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      composer.write();
      const file = createFile('a.pdf');
      const [id] = composer.attach([file]);
      await settle();
      if (id === undefined) throw new Error('O arquivo não entrou');
      await composer.removeAttachment(id);
      expect(api.attach.mock.lastCall?.[2].signal.aborted).toBe(true);
      finish(toAttachment(id, file));
      await settle();
      expect(composer.attachments()).toEqual([]);
      expect(api.detach).toHaveBeenCalledWith(expect.anything(), id);
    });

    it('avisa se um arquivo falhar depois de a mensagem ser fechada', async () => {
      const { api, composer, snackbar } = setUp();
      let fail: (cause: unknown) => void = () => undefined;
      api.attach.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        }),
      );
      composer.write();
      composer.attach([createFile('a.pdf')]);
      await settle();
      await composer.close();
      fail(refuse(500, 'unknown'));
      await settle();
      expect(snackbar.show).toHaveBeenLastCalledWith(expect.stringContaining('a.pdf'), {
        intent: 'danger',
      });
    });

    it('se não der para remover, o anexo volta', async () => {
      const { api, composer, snackbar } = setUp();
      composer.write();
      const [id] = composer.attach([createFile('a.pdf')]);
      await settle();
      api.detach.mockRejectedValueOnce(refuse(500, 'unknown'));
      if (id !== undefined) await composer.removeAttachment(id);
      expect(composer.attachments()).toHaveLength(1);
      expect(snackbar.show).toHaveBeenCalled();
    });

    async function openChanged(code: string) {
      const context = setUp();
      const { api, composer } = context;
      const file = createFile('a.pdf');
      const attachment = toAttachment(SAVED as string as DraftAttachment['id'], file, true);
      api.read.mockResolvedValueOnce({
        id: SAVED,
        revision: 3,
        content: {
          ...CONTENT,
          body: [
            {
              type: 'paragraph',
              content: [
                { type: 'image', attrs: { attachmentId: attachment.id, alt: '', width: 9 } },
              ],
            },
          ],
        },
        attachments: [attachment],
        sourceAttachments: [],
        updatedAt: 0,
      });
      await composer.open(SAVED);
      api.save.mockRejectedValueOnce(refuse(409, code));
      composer.update({ subject: 'Meu' });
      await vi.advanceTimersByTimeAsync(1_000);
      return { ...context, attachment };
    }

    it('separar da outra aba leva os anexos', async () => {
      const { api, composer, attachment } = await openChanged('draft_changed');
      api.copyAttachments.mockResolvedValueOnce([attachment]);
      await composer.keepMine();
      expect(api.copyAttachments).toHaveBeenCalledWith(SAVED, api.save.mock.lastCall?.[0]);
      expect(composer.attachments()).toEqual([attachment]);
      expect(composer.conflict()).toBeUndefined();
    });

    it('se o outro rascunho não existe mais, o texto fica e a perda é avisada', async () => {
      const { api, composer } = await openChanged('not_found');
      api.copyAttachments.mockRejectedValueOnce(refuse(404, 'not_found'));
      await composer.keepMine();
      expect(composer.attachments()).toEqual([]);
      expect(composer.content()?.body).toEqual([{ type: 'paragraph' }]);
      expect(composer.fileError()).toBeTruthy();
    });

    it('sem conexão ao separar, continua no rascunho de antes', async () => {
      const { api, composer } = await openChanged('draft_changed');
      api.copyAttachments.mockRejectedValueOnce(refuse(0, ''));
      await composer.keepMine();
      expect(composer.attachments()).toHaveLength(1);
      expect(composer.conflict()).toBe('changed');
    });
  });
});
