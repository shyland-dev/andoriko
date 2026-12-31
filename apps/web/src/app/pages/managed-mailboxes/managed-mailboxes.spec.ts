import { TestBed } from '@angular/core/testing';
import type { MailboxId, ManagedMailbox, Person, UserId } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { openApp, SIGNED_IN, USER } from '../../../testing/open-app';

const URL = '/api/managed-mailboxes';
const ID = '019b4d5e-0001-7000-8000-000000000001' as MailboxId;
const BIA = '019b4d5e-0000-7000-8000-000000000002' as UserId;
const OK = { status: 204, statusText: 'No Content' };
const PEOPLE: Person[] = [
  { ...USER, status: 'active', deletesAt: null },
  {
    id: BIA,
    name: 'Bia',
    email: 'bia@example.com',
    role: 'member',
    picture: null,
    status: 'active',
    deletesAt: null,
  },
];
const MAILBOX: ManagedMailbox = {
  id: ID,
  name: 'Vendas',
  picture: null,
  addresses: ['vendas@example.com'],
  members: [{ id: BIA, name: 'Bia' }],
  deletesAt: null,
};

async function open(path: string, mailboxes: ManagedMailbox[]) {
  const app = await openApp('/settings/appearance', SIGNED_IN);
  void app.router.navigateByUrl(path);
  const answer = async (next = mailboxes) => {
    await vi.waitFor(() => {
      app.http.expectOne(URL).flush({ mailboxes: next });
    });
    app.http.match('/api/people').forEach((request) => {
      request.flush({ people: PEOPLE, invites: [] });
    });
    await app.settle();
  };
  await answer();
  const press = (label: string) => {
    app.element.querySelector<HTMLElement>(`button[aria-label="${label}"]`)?.click();
  };
  return { ...app, answer, press };
}
const openOne = (mailbox = MAILBOX) => open(`/settings/mailboxes/${ID}`, [mailbox]);
const confirmWith = (answer: boolean) =>
  vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(answer);

describe('ManagedMailboxes', () => {
  it('mostra endereços, avisa da caixa sem ninguém e abre a escolhida', async () => {
    const app = await open('/settings/mailboxes', [
      MAILBOX,
      { ...MAILBOX, id: BIA as string as MailboxId, name: 'Nova', addresses: [], members: [] },
    ]);
    const rows = app.element.querySelectorAll<HTMLElement>('app-managed-mailboxes shy-list-item');
    expect(rows[0]?.textContent).toContain('vendas@example.com');
    expect(rows[0]?.textContent).not.toContain('Ninguém acessa');
    expect(rows[1]?.textContent).toContain('Ninguém acessa');
    expect(rows[1]?.textContent).toContain('Sem endereço');
  });

  it('cria e abre a caixa nova', async () => {
    const app = await open('/settings/mailboxes', []);
    app.type('app-managed-mailboxes input', 'Vendas');
    app.submit();
    const request = app.http.expectOne(URL);
    expect(request.request.body).toEqual({ name: 'Vendas' });
    request.flush({ id: ID }, { status: 201, statusText: 'Created' });
    await app.answer([MAILBOX]);
    expect(app.router.url).toBe(`/settings/mailboxes/${ID}`);
    expect(app.element.querySelector('h1')?.textContent).toBe('Vendas');
  });
});

describe('ManagedMailboxPage', () => {
  it('quem administra só se inclui depois de confirmar', async () => {
    const app = await openOne();
    const confirm = confirmWith(false);
    app.press('Incluir Ana');
    await app.settle();
    expect(confirm.mock.calls[0]?.[0].message).toContain('Atividades');
    app.http.expectNone(`${URL}/${ID}/members/${USER.id}`);
    confirm.mockResolvedValue(true);
    app.press('Incluir Ana');
    const request = await vi.waitFor(() =>
      app.http.expectOne({ method: 'PUT', url: `${URL}/${ID}/members/${USER.id}` }),
    );
    request.flush(null, OK);
    await app.answer();
  });

  it('tira o acesso de outra pessoa', async () => {
    const app = await openOne();
    app.press('Tirar o acesso de Bia');
    app.http.expectOne({ method: 'DELETE', url: `${URL}/${ID}/members/${BIA}` }).flush(null, OK);
    await app.answer([{ ...MAILBOX, members: [] }]);
    expect(app.element.querySelector('button[aria-label="Incluir Bia"]')).not.toBeNull();
  });

  it('explica o endereço repetido e mantém o que foi digitado', async () => {
    const app = await openOne();
    app.type('input[type="email"]', 'outro@example.com');
    app.element
      .querySelector('input[type="email"]')
      ?.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    app.http
      .expectOne(`${URL}/${ID}/addresses`)
      .flush(
        { error: { code: 'address_taken', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    await app.settle();
    expect(app.element.textContent).toContain('já é de uma caixa');
    expect(app.element.querySelector<HTMLInputElement>('input[type="email"]')?.value).toBe(
      'outro@example.com',
    );
  });

  it('depois de incluir um endereço, o campo volta limpo e sem erro', async () => {
    const app = await openOne();
    const input = () => app.element.querySelector<HTMLInputElement>('input[type="email"]');
    app.type('input[type="email"]', 'outro@example.com');
    input()
      ?.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    app.http.expectOne(`${URL}/${ID}/addresses`).flush({ route: 'ready' });
    await app.answer();
    expect(input()?.value).toBe('');
    expect(app.element.textContent).toContain('já recebe nesta caixa');
    expect(app.element.textContent).not.toContain('Digite um endereço completo');
  });

  it('se o endereço ainda não recebe, diz por que e leva a Domínios', async () => {
    const app = await openOne();
    app.type('input[type="email"]', ' Oi@example.com ');
    app.element
      .querySelector('input[type="email"]')
      ?.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    const request = app.http.expectOne(`${URL}/${ID}/addresses`);
    expect(request.request.body).toEqual({ address: 'oi@example.com' });
    request.flush({ route: 'elsewhere' });
    await app.answer();
    const alert = app.element.querySelector('app-managed-mailbox shy-alert');
    expect(alert?.textContent).toContain('oi@example.com está na caixa, mas hoje');
    expect(alert?.querySelector('a')?.getAttribute('href')).toBe('/settings/domains');
  });

  it('em exclusão, só oferece trazer de volta', async () => {
    const app = await openOne({ ...MAILBOX, deletesAt: Date.UTC(2027, 0, 24, 12) });
    expect(app.element.textContent).toMatch(/Será excluída em 24 de jan/);
    expect(app.element.querySelector('app-managed-mailbox input')).toBeNull();
    app.click('Trazer de volta');
    expect(app.http.expectOne(`${URL}/${ID}/status`).request.body).toEqual({ status: 'active' });
  });

  it('caixa que não existe mais', async () => {
    const app = await open(`/settings/mailboxes/${ID}`, []);
    expect(app.element.textContent).toContain('Caixa não encontrada');
  });
});
