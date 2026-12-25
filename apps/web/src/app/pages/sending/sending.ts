import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AlertComponent, ButtonComponent, SkeletonComponent } from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import { ProviderForm } from './provider-form';
import { SendingApi } from './sending-api';

@Component({
  selector: 'app-sending',
  imports: [AlertComponent, ButtonComponent, ProviderForm, SkeletonComponent],
  templateUrl: './sending.html',
  styleUrl: './sending.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sending {
  private readonly api = inject(SendingApi);

  protected readonly messages = inject(I18n).messages;
  protected readonly domains = rxResource({ stream: () => this.api.domains() });
}
