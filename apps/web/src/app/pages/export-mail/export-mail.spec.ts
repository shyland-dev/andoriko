import { MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, USER } from '../../../testing/open-app';

const url = `/api/mailboxes/${MAILBOX.id}/export`;

async function open(mailboxes = [MAILBOX, OTHER_MAILBOX]) {
  // Vale para qualquer pessoa, não só para quem administra.
  const user = { ...USER, role: 'member' as const };
  const app = await openApp('/settings/export', { status: 'signed_in', user }, { mailboxes });
  const links: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    links.push(this.pathname);
  });
  const buttons = app.element.querySelectorAll<HTMLButtonElement>('app-export-mail button');
  return { ...app, buttons, links };
}

describe('ExportMail', () => {
  it('baixa a caixa escolhida depois de conferir a identidade', async () => {
    const app = await open();
    expect(app.buttons).toHaveLength(2);
    app.buttons[0]?.click();
    expect(app.links).toEqual([]);
    app.http.expectOne({ method: 'POST', url }).flush(null);
    await app.settle();
    expect(app.links).toEqual([url]);
  });

  it('se a caixa não está mais lá, avisa e não baixa', async () => {
    const app = await open();
    app.buttons[0]?.click();
    app.http
      .expectOne({ method: 'POST', url })
      .flush(
        { error: { code: 'not_found', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    await app.settle();
    expect(app.links).toEqual([]);
    expect(app.element.querySelector('app-export-mail [role="alert"]')).not.toBeNull();
  });

  it('sem caixa, diz isso', async () => {
    const { buttons, element } = await open([]);
    expect(buttons).toHaveLength(0);
    expect(element.querySelector('app-export-mail')?.textContent).toContain('caixa');
  });
});
