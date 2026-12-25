import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { DraftContent, DraftId, Mailbox, MessageId } from '@andoriko/contracts';
import { SnackbarService } from '@shyland-dev/ui';

import { createMessage, MAILBOX } from '../../testing/mail';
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
};

function refuse(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { error: { code, message: 'Recusado' } } });
}

function setUp() {
  const api = {
    read: vi.fn((id: DraftId) =>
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
    send: vi.fn<DraftApi['send']>().mockResolvedValue(MESSAGE),
    undoSend: vi.fn<DraftApi['undoSend']>().mockResolvedValue(),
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

    composer.keepMine();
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
    expect(api.send).toHaveBeenCalledWith(SAVED, 4);
    expect(composer.isOpen()).toBe(false);

    await answer('undo');
    await sending;
    expect(api.undoSend).toHaveBeenCalledWith(MESSAGE);
    expect(composer.isOpen()).toBe(true);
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
      expect(api.send).toHaveBeenCalledExactlyOnceWith(expect.anything(), 1);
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
});
