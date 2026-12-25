import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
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
import { I18n } from '../../i18n/i18n';
import { describeDiagnosis, type CheckLevel } from './describe-diagnosis';
import { DomainsApi } from './domains-api';

const LOOKS = {
  ok: { icon: 'check-circle', intent: 'success' },
  info: { icon: 'info-circle', intent: 'neutral' },
  warning: { icon: 'exclamation-triangle', intent: 'warning' },
  problem: { icon: 'exclamation-octagon', intent: 'danger' },
} as const satisfies Record<CheckLevel, { icon: string; intent: string }>;

/** O que está certo e o que falta em um domínio, com o caminho para resolver. Só lê. */
@Component({
  selector: 'app-domain-check',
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
  templateUrl: './domain-check.html',
  styleUrl: './domains.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DomainCheck {
  private readonly api = inject(DomainsApi);

  readonly domain = input.required<string>();

  protected readonly messages = inject(I18n).messages;
  protected readonly looks = LOOKS;
  protected readonly diagnosis = rxResource({
    params: () => this.domain(),
    stream: ({ params }) => this.api.diagnose(params),
  });
  protected readonly error = computed(() => {
    const error = this.diagnosis.error();
    return error && describeRequestError(readRequestError(error.cause ?? error), this.messages());
  });
  protected readonly checks = computed(() =>
    this.diagnosis.hasValue()
      ? describeDiagnosis(this.diagnosis.value(), this.messages())
      : undefined,
  );
  protected readonly summary = computed(() => {
    const attention = (this.checks() ?? []).filter(
      ({ level }) => level === 'problem' || level === 'warning',
    ).length;
    return this.messages().domains.summary(attention);
  });
}
