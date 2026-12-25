import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  canManageRole,
  INVITE_DAYS,
  invitedRoleSchema,
  inviteRequestSchema,
  type InvitedRole,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  FormFieldComponent,
  IconComponent,
  InputComponent,
  SegmentedComponent,
  SegmentedItemComponent,
} from '@shyland-dev/ui';

import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { Session } from '../../session/session';
import { PeopleApi } from './people-api';

/** Cria um convite e mostra o link, que não aparece de novo. */
@Component({
  selector: 'app-invite-form',
  imports: [
    AlertComponent,
    ButtonComponent,
    FormFieldComponent,
    IconComponent,
    InputComponent,
    ReactiveFormsModule,
    SegmentedComponent,
    SegmentedItemComponent,
    SettingsSection,
  ],
  templateUrl: './invite-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteForm {
  private readonly api = inject(PeopleApi);
  private readonly user = inject(Session).user;
  private readonly builder = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly created = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly days = INVITE_DAYS;
  protected readonly link = signal<{ name: string; url: string } | undefined>(undefined);
  protected readonly copyState = signal<'idle' | 'copied' | 'failed'>('idle');
  protected readonly roles = computed(() => {
    const user = this.user();
    return invitedRoleSchema.options.filter((role) => user && canManageRole(user, role));
  });
  protected readonly form = this.builder.group({
    name: ['', matchesSchema(inviteRequestSchema.shape.name)],
    role: this.builder.control<InvitedRole>('member'),
  });

  protected async submit(): Promise<void> {
    if (this.request.sending() || !readyToSend(this.form, this.host)) return;
    this.link.set(undefined);
    this.copyState.set('idle');
    const result = await this.request.run(() => this.api.invite(this.form.getRawValue()));
    if (!result.ok) return;
    const { invite, token } = result.value;
    // Depois do `#`, o token não chega a nenhum servidor nem log.
    this.link.set({ name: invite.name, url: `${location.origin}/invite#${token}` });
    this.form.reset();
    this.created.emit();
  }

  protected async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.copyState.set('copied');
    } catch {
      this.copyState.set('failed');
    }
  }
}
