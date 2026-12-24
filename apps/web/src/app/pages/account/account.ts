import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ActiveSessions } from '../../account/active-sessions';
import { PasswordForm } from '../../account/password-form';
import { ProfileForm } from '../../account/profile-form';
import { I18n } from '../../i18n/i18n';

@Component({
  selector: 'app-account',
  imports: [ActiveSessions, PasswordForm, ProfileForm],
  templateUrl: './account.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Account {
  protected readonly messages = inject(I18n).messages;
}
