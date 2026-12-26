import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  canManagePerson,
  canManageRole,
  roleSchema,
  type Invite,
  type Person,
  type PersonStatus,
  type Role,
} from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  DialogService,
  DividerComponent,
  IconButtonComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  MenuComponent,
  MenuDirective,
  MenuItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';
import { InviteForm } from './invite-form';
import { PeopleApi } from './people-api';

/** Quem usa a instalação. Só mostra as ações que a API aceita de quem está vendo. */
@Component({
  selector: 'app-people',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    DividerComponent,
    IconButtonComponent,
    IconComponent,
    InviteForm,
    ListComponent,
    ListItemComponent,
    MenuComponent,
    MenuDirective,
    MenuItemComponent,
    SettingsSection,
    SkeletonComponent,
  ],
  templateUrl: './people.html',
  styleUrl: './people.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class People {
  private readonly api = inject(PeopleApi);
  private readonly dialog = inject(DialogService);
  private readonly i18n = inject(I18n);
  private readonly user = inject(Session).user;

  protected readonly messages = this.i18n.messages;
  protected readonly request = injectRequest();
  protected readonly data = rxResource({ stream: () => this.api.list() });
  protected readonly people = computed(() => {
    const user = this.user();
    if (user === undefined || !this.data.hasValue()) return undefined;
    return this.data.value().people.map((person) => ({
      ...person,
      isSelf: person.id === user.id,
      canManage: canManagePerson(user, person),
      roles: roleSchema.options.filter((role) => role !== person.role && canManageRole(user, role)),
      leavesOn: person.deletesAt === null ? undefined : this.formatDate(person.deletesAt),
    }));
  });
  protected readonly invites = computed(() => {
    const user = this.user();
    if (user === undefined || !this.data.hasValue()) return [];
    return this.data.value().invites.map((invite) => ({
      ...invite,
      canManage: canManageRole(user, invite.role),
      expiresOn: this.formatDate(invite.expiresAt),
    }));
  });

  protected async changeRole(person: Person, role: Role): Promise<void> {
    await this.run(() => this.api.changeRole(person.id, role));
  }

  /** Desativar e excluir tiram o acesso na hora, então dizem antes o que acontece. */
  protected async leave(person: Person, status: Exclude<PersonStatus, 'active'>): Promise<void> {
    const texts = this.messages().people.leaving[status];
    const confirmed = await this.dialog.confirm({
      title: texts.title(person.name),
      message: texts.warning,
      intent: 'danger',
      confirmLabel: texts.action,
      cancelLabel: this.messages().common.cancel,
    });
    if (confirmed) await this.run(() => this.api.changeStatus(person.id, status));
  }

  protected async restore(person: Person): Promise<void> {
    await this.run(() => this.api.changeStatus(person.id, 'active'));
  }

  protected async cancelInvite({ id }: Invite): Promise<void> {
    await this.run(() => this.api.cancelInvite(id));
  }

  /** Mesmo com erro, a lista é lida de novo: outra pessoa pode ter mudado a mesma conta. */
  private async run(action: () => Promise<void>): Promise<void> {
    const result = await this.request.run(action);
    if (result.ok || result.error.code !== 'confirmation_required') this.data.reload();
  }

  private formatDate(time: number): string {
    return new Date(time).toLocaleDateString(this.i18n.locale(), { dateStyle: 'medium' });
  }
}
