import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { ReceivingBlocker } from '@andoriko/contracts';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { describeRequestError, readRequestError } from '../../forms/request-error';
import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { DomainsApi } from './domains-api';

/** Mostra o que ligar o recebimento cria no DNS e só muda depois do botão. */
@Component({
  selector: 'app-connect-receiving',
  imports: [
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    RouterLink,
    SkeletonComponent,
  ],
  templateUrl: './connect-receiving.html',
  styleUrl: './domains.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectReceiving {
  private readonly api = inject(DomainsApi);

  readonly domain = input.required<string>();
  /** Vem de `?host=`. Sem ele, vale o próprio domínio. */
  readonly host = input<string>();

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly target = computed(() => this.host() ?? this.domain());
  protected readonly plan = rxResource({
    params: () => ({ domain: this.domain(), host: this.target() }),
    stream: ({ params }) => this.api.previewReceiving(params.domain, params.host),
  });
  protected readonly error = computed(() => {
    const error = this.plan.error();
    return error && describeRequestError(readRequestError(error.cause ?? error), this.messages());
  });

  protected describe(blocker: ReceivingBlocker): string {
    const { blockers } = this.messages().domains.receiving;
    switch (blocker.kind) {
      case 'inactive':
        return blockers.inactive;
      case 'domain_first':
        return blockers.domainFirst(this.domain());
      case 'other_servers':
        return blockers.otherServers(blocker.servers.join(', '));
      case 'other_spf':
        return blockers.otherSpf(blocker.record);
    }
  }

  protected async connect(version: string): Promise<void> {
    if (this.request.sending()) return;
    const request = { host: this.target(), version };
    await this.request.run(() => this.api.connectReceiving(this.domain(), request));
    // Depois de uma falha também: parte pode ter mudado, e a prévia mostra só o que falta.
    this.plan.reload();
  }
}
