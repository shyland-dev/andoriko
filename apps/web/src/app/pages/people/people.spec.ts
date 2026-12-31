import { TestBed } from '@angular/core/testing';
import type { Invite, InviteId, Person, Role, UserId } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { openApp, USER } from '../../../testing/open-app';

const idOf = (index: number) => `019b4d5e-0000-7000-8000-00000000000${index.toString()}`;
const person = (index: number, name: string, role: Role, more: Partial<Person> = {}): Person => ({
  id: idOf(index) as UserId,
  name,
  email: `${name.toLowerCase()}@example.com`,
  role,
  picture: null,
  status: 'active',
  deletesAt: null,
  ...more,
});
const PEOPLE = [
  person(1, 'Ana', 'owner'),
  person(2, 'Bia', 'admin'),
  person(3, 'Caio', 'member'),
  person(4, 'Davi', 'member', { status: 'deleting', deletesAt: Date.UTC(2027, 0, 24, 12) }),
];
const INVITE: Invite = {
  id: idOf(9) as InviteId,
  name: 'Eva',
  role: 'member',
  expiresAt: Date.UTC(2027, 0, 1, 12),
};

async function open(role: Role = 'owner', self = 1) {
  const user = { ...USER, id: idOf(self) as UserId, role };
  const app = await openApp('/settings/appearance', { status: 'signed_in', user });
  void app.router.navigateByUrl('/settings/people');
  const answer = async (people = PEOPLE, invites = [INVITE]) => {
    await vi.waitFor(() => {
      app.http.expectOne('/api/people').flush({ people, invites });
    });
    await app.settle();
  };
  await answer();
  /** Abre o menu da pessoa e devolve os rótulos. */
  const menuOf = async (name: string) => {
    const button = app.element.querySelector<HTMLElement>(`button[aria-label="Ações de ${name}"]`);
    button?.click();
    await app.settle();
    return [...document.querySelectorAll<HTMLElement>('[shyMenuItem]')];
  };
  return { ...app, answer, menuOf };
}
const labels = (items: HTMLElement[]) => items.map((item) => item.textContent.trim());
const choose = (items: HTMLElement[], label: string) => {
  items.find((item) => item.textContent.trim() === label)?.click();
};

describe('People', () => {
  it('mostra papel, situação e só as ações possíveis', async () => {
    const app = await open();
    const rows = [...app.element.querySelectorAll('app-people shy-list-item')];
    expect(rows[0]?.textContent).toContain('Você');
    expect(rows[0]?.querySelector('button')).toBeNull();
    expect(rows[3]?.textContent).toMatch(/24 de jan/);
    expect(labels(await app.menuOf('Caio'))).toEqual([
      'Tornar admin',
      'Tornar dono',
      'Desativar',
      'Excluir',
    ]);
  });

  it('o admin só cuida de membros', async () => {
    const app = await open('admin', 2);
    expect(app.element.querySelector('button[aria-label="Ações de Ana"]')).toBeNull();
    expect(labels(await app.menuOf('Caio'))).toEqual(['Desativar', 'Excluir']);
    // Só há um papel para convidar: não há o que escolher.
    expect(app.element.querySelector('app-invite-form shy-segmented')).toBeNull();
  });

  it('muda o papel e lê a lista de novo', async () => {
    const app = await open();
    choose(await app.menuOf('Caio'), 'Tornar admin');
    const request = app.http.expectOne(`/api/people/${idOf(3)}/role`);
    expect(request.request.body).toEqual({ role: 'admin' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await app.answer([person(3, 'Caio', 'admin')]);
    expect(app.element.querySelector('app-people shy-list-item')?.textContent).toContain('Admin');
  });

  it('desativar explica antes, e restaurar é direto', async () => {
    const app = await open();
    const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);
    choose(await app.menuOf('Caio'), 'Desativar');
    await app.settle();
    expect(confirm.mock.calls[0]?.[0].message).toContain('na hora');
    app.http.expectNone(`/api/people/${idOf(3)}/status`);
    confirm.mockResolvedValue(true);
    choose(await app.menuOf('Caio'), 'Desativar');
    await vi.waitFor(() => {
      const request = app.http.expectOne(`/api/people/${idOf(3)}/status`);
      expect(request.request.body).toEqual({ status: 'disabled' });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });
    await app.answer();
    choose(await app.menuOf('Davi'), 'Reativar');
    expect(app.http.expectOne(`/api/people/${idOf(4)}/status`).request.body).toEqual({
      status: 'active',
    });
  });

  it('cria o convite e mostra o link uma vez', async () => {
    const app = await open();
    app.type('app-invite-form input', 'Eva');
    app.submit();
    const request = app.http.expectOne('/api/people/invites');
    expect(request.request.body).toEqual({ name: 'Eva', role: 'member' });
    request.flush(
      { invite: INVITE, token: 'c'.repeat(43) },
      { status: 201, statusText: 'Created' },
    );
    await app.answer();
    const link = app.element.querySelector<HTMLInputElement>('app-invite-form input[readonly]');
    expect(link?.value).toBe(`${location.origin}/invite#${'c'.repeat(43)}`);
  });

  it('cancela um convite', async () => {
    const app = await open();
    app.element
      .querySelector<HTMLElement>('button[aria-label="Cancelar o convite de Eva"]')
      ?.click();
    const request = app.http.expectOne(`/api/people/invites/${INVITE.id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await app.answer(PEOPLE, []);
    expect(app.element.textContent).not.toContain('Convites em aberto');
  });
});
