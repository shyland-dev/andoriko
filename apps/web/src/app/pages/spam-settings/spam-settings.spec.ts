import { MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const url = `/api/mailboxes/${MAILBOX.id}/spam-level`;

async function open() {
  const app = await openApp('/settings/spam', SIGNED_IN, { mailboxes: [MAILBOX, OTHER_MAILBOX] });
  await app.settle();
  const text = () => app.element.querySelector('app-spam-settings')?.textContent ?? '';
  const choose = async (label: string) => {
    app.element.querySelector<HTMLElement>('app-spam-settings [role="combobox"]')?.click();
    await app.settle();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.textContent.includes(label))
      ?.click();
    await app.settle();
  };
  return Object.assign(app, { choose, text });
}

describe('SpamSettings', () => {
  it('salva ao escolher, e explica o nível', async () => {
    const app = await open();
    expect(app.text()).toContain('Nível em Pessoal');
    await app.choose('Alto');
    const request = app.http.expectOne({ method: 'PUT', url });
    expect(request.request.body).toEqual({ level: 'high' });
    app.mailboxes = [{ ...MAILBOX, spamLevel: 'high' }, OTHER_MAILBOX];
    request.flush(null);
    await vi.waitFor(async () => {
      await app.settle();
      expect(document.body.textContent).toContain('Nível de Pessoal salvo');
      expect(app.text()).toContain('Com poucos sinais');
    });
  });

  it('se não salvar, avisa e volta ao que valia', async () => {
    const app = await open();
    await app.choose('Desligado');
    app.http.expectOne({ method: 'PUT', url }).flush('', { status: 500, statusText: 'Erro' });
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.querySelector('app-spam-settings [role="alert"]')).not.toBeNull();
      expect(app.text()).not.toContain('Nada vai sozinho');
    });
  });
});
