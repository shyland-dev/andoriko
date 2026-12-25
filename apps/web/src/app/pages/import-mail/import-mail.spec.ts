import { TestBed } from '@angular/core/testing';
import type { TestRequest } from '@angular/common/http/testing';

import { fileOf } from '../../../testing/file';
import { MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';
import { MailImport } from '../../import/mail-import';

const url = `/api/mailboxes/${MAILBOX.id}`;
const mbox = (total: number) =>
  Array.from(
    { length: total },
    (_, index) =>
      `From a@example.org Thu Dec 24 15:00:00 2026\nSubject: ${(index + 1).toString()}\n\nx\n\n`,
  ).join('');

async function open() {
  const app = await openApp('/settings/import', SIGNED_IN, {
    mailboxes: [MAILBOX, OTHER_MAILBOX],
  });
  const text = () => app.element.querySelector('app-import-mail')?.textContent ?? '';
  const choose = async (file: File) => {
    const input = app.element.querySelector<HTMLInputElement>('app-import-mail input[type=file]');
    if (input === null) throw new Error('Sem campo de arquivo');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await app.settle();
    app.click('Importar');
    app.http.expectOne({ method: 'POST', url: `${url}/imports` }).flush(null);
  };
  /** As próximas mensagens a caminho. */
  const next = (total: number) =>
    vi.waitFor(() => {
      const found = app.http.match((request) => request.url.startsWith(`${url}/messages`));
      pending.push(...found);
      expect(pending).toHaveLength(total);
      return pending.splice(0);
    });
  const pending: TestRequest[] = [];
  const see = (expected: string) =>
    vi.waitFor(async () => {
      await app.settle();
      expect(text()).toContain(expected);
    });
  return { ...app, choose, next, see, text };
}

const answer = (requests: TestRequest[], outcome = 'imported') => {
  for (const request of requests) request.flush({ outcome });
};
const refuse = (request: TestRequest | undefined, status: number, code: string) =>
  request?.flush({ error: { code, message: 'x' } }, { status, statusText: 'Erro' });

describe('ImportMail', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('envia até 4 por vez e conta o que entrou, repetiu e falhou', async () => {
    const app = await open();
    await app.choose(fileOf(mbox(6)));
    const first = await app.next(4);
    expect(first[0]?.request.urlWithParams).toBe(`${url}/messages?folder=archive`);
    expect(await (first[0]?.request.body as Blob).text()).toBe('Subject: 1\n\nx\n');
    await app.see('Importando para Pessoal');
    expect(TestBed.inject(MailImport).progress()?.status).toBe('running');
    answer(first.slice(0, 1));
    answer(first.slice(1, 2), 'duplicate');
    answer(first.slice(2, 3), 'draft');
    refuse(first[3], 422, 'message_unreadable');
    answer(await app.next(2));
    await app.see('Importação para Pessoal concluída');
    expect(app.text()).toContain('3 mensagens importadas');
    expect(app.text()).toContain('1 já estavam na caixa');
    expect(app.text()).toContain('1 rascunhos ficaram de fora');
    expect(app.text()).toContain('Mensagem 4 de caixa.mbox: não é um e-mail válido');
    expect(Object.keys(localStorage).filter((key) => key.includes('import'))).toEqual([]);
  });

  it('para, e o mesmo arquivo continua de onde estava', async () => {
    const app = await open();
    await app.choose(fileOf(mbox(6)));
    const first = await app.next(4);
    await app.see('Parar');
    app.click('Parar');
    // A segunda ainda não respondeu: só a primeira conta como feita.
    answer(first.slice(0, 1));
    answer(first.slice(2));
    answer(first.slice(1, 2));
    await app.see('A importação para Pessoal parou');
    expect(app.text()).toContain('continuar de onde parou');

    await app.choose(fileOf(mbox(6)));
    const rest = await app.next(2);
    expect(await (rest[0]?.request.body as Blob).text()).toContain('Subject: 5');
    answer(rest);
    await app.see('concluída');
    expect(app.text()).toContain('4 já tinham sido lidas');
  });

  it('se a pessoa perde o acesso, para e explica', async () => {
    const app = await open();
    await app.choose(fileOf(mbox(1)));
    refuse((await app.next(1))[0], 404, 'not_found');
    await app.see('A caixa não aceitou as mensagens');
  });

  it('os avisos dos arquivos seguem o idioma', async () => {
    const app = await open();
    const input = app.element.querySelector<HTMLInputElement>('app-import-mail input[type=file]');
    if (input === null) throw new Error('Sem campo de arquivo');
    Object.defineProperty(input, 'files', { value: [fileOf(mbox(1))], configurable: true });
    input.dispatchEvent(new Event('change'));
    await app.settle();
    expect(app.text()).toContain('1 arquivo adicionado');
    const remove = '[aria-label="Remover caixa.mbox"]';
    app.element.querySelector<HTMLButtonElement>(remove)?.click();
    await app.settle();
    expect(app.text()).toContain('caixa.mbox removido');
  });

  it('um arquivo compactado pede para extrair', async () => {
    const app = await open();
    await app.choose(fileOf('PK\u0003\u0004zip'));
    await app.see('O arquivo está compactado');
    app.http.expectNone((request) => request.url.startsWith(`${url}/messages`));
  });

  it('repete a que caiu por rede', async () => {
    const app = await open();
    await app.choose(fileOf(mbox(1)));
    (await app.next(1))[0]?.error(new ProgressEvent('error'));
    const [again] = await vi.waitFor(() => app.next(1), 4_000);
    again?.flush({ outcome: 'duplicate' });
    await app.see('concluída');
  });
});
