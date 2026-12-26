import { TestBed } from '@angular/core/testing';
import { DialogService } from '@shyland-dev/ui';

import { MAILBOX, OTHER_MAILBOX } from '../../../testing/mail';
import { openApp, SIGNED_IN } from '../../../testing/open-app';

const url = `/api/mailboxes/${MAILBOX.id}/retention`;
const body = { folder: 'trash', days: 30 };

/** Abre a página e escolhe 30 dias para a lixeira da primeira caixa. */
async function choose(count: number) {
  const app = await openApp('/settings/retention', SIGNED_IN, {
    mailboxes: [MAILBOX, OTHER_MAILBOX],
  });
  const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);
  await app.settle();
  const field = () => app.element.querySelector<HTMLElement>('app-retention [role="combobox"]');
  field()?.click();
  await app.settle();
  [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    .find((option) => option.textContent.includes('30 dias'))
    ?.click();
  await app.settle();
  const preview = app.http.expectOne({ method: 'POST', url: `${url}-preview` });
  expect(preview.request.body).toEqual(body);
  preview.flush({ count });
  return Object.assign(app, { confirm, field });
}

describe('Retention', () => {
  it('se nada seria apagado, salva sem perguntar', async () => {
    const app = await choose(0);
    expect(app.confirm).not.toHaveBeenCalled();
    const request = await vi.waitFor(() => app.http.expectOne({ method: 'PUT', url }));
    expect(request.request.body).toEqual(body);
    app.mailboxes = [{ ...MAILBOX, retention: { trash: 30, spam: null } }, OTHER_MAILBOX];
    request.flush(null);
    await vi.waitFor(async () => {
      await app.settle();
      expect(document.body.textContent).toContain('Prazo de Pessoal salvo');
      expect(app.field()?.textContent).toContain('30 dias');
    });
  });

  it('diz quantas serão apagadas, e desistir não muda nada', async () => {
    const app = await choose(1_234);
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.field()?.textContent).toContain('Nunca');
    });
    expect(app.confirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Apagar 1.234 mensagens?', intent: 'danger' }),
    );
    app.http.expectNone({ method: 'PUT', url });
  });
});
