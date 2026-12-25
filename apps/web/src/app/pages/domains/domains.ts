import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { DomainSummary } from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import { DomainsApi } from './domains-api';
import { TokenForm } from './token-form';

/** Os domínios no Cloudflare e o token que os lê. */
@Component({
  selector: 'app-domains',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SkeletonComponent,
    TokenForm,
  ],
  templateUrl: './domains.html',
  styleUrl: './domains.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Domains {
  private readonly api = inject(DomainsApi);
  private readonly router = inject(Router);

  protected readonly messages = inject(I18n).messages;
  protected readonly data = rxResource({ stream: () => this.api.list() });

  protected open({ domain }: DomainSummary): void {
    void this.router.navigate(['/settings/domains', domain]);
  }
}
