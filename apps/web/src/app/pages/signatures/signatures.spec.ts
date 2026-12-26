import { MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const SIGNATURE = [
  { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Ana' }] },
];

async function open() {
  const app = await openApp('/settings/signatures', SIGNED_IN, {
    mailboxes: [{ ...MAILBOX, signature: SIGNATURE }, OTHER_MAILBOX],
  });
  await vi.waitFor(async () => {
    await app.settle();
    expect(app.element.querySelectorAll('app-signature-form .rich-text-body')).toHaveLength(2);
  });
  return app;
}

describe('Signatures', () => {
  it('mostra a de cada caixa, sem oferecer imagem', async () => {
    const { element } = await open();
    const [first, second] = element.querySelectorAll('app-signature-form');
    expect(first?.textContent).toContain('ana@example.com');
    expect(first?.querySelector('.rich-text-body')?.textContent).toBe('Ana');
    expect(second?.querySelector('.rich-text-body')?.textContent).toBe('');
    expect(element.querySelector('input[type="file"]')).toBeNull();
  });

  it('salva e avisa', async () => {
    const app = await open();
    app.click('Salvar');
    const request = app.http.expectOne(`/api/mailboxes/${MAILBOX.id}/signature`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ signature: SIGNATURE });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.textContent).toContain('Assinatura salva.');
    });
  });

  it('a falha aparece, e o texto continua', async () => {
    const app = await open();
    app.click('Salvar');
    app.http
      .expectOne(`/api/mailboxes/${MAILBOX.id}/signature`)
      .flush('', { status: 500, statusText: 'Erro' });
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.querySelector('[role="alert"]')).not.toBeNull();
    });
    expect(app.element.querySelector('.rich-text-body')?.textContent).toBe('Ana');
  });
});
