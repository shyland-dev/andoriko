import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AlertComponent,
  BadgeComponent,
  ButtonComponent,
  DialogService,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { describeRequestError, readRequestError } from '../../forms/request-error';
import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { describeDiagnosis, type CheckLevel, type Repair } from './describe-diagnosis';
import { DomainsApi } from './domains-api';

const LOOKS = {
  ok: { icon: 'check-circle', intent: 'success' },
  info: { icon: 'info-circle', intent: 'neutral' },
  warning: { icon: 'exclamation-triangle', intent: 'warning' },
  problem: { icon: 'exclamation-octagon', intent: 'danger' },
} as const satisfies Record<CheckLevel, { icon: string; intent: string }>;

/** O que está certo e o que falta em um domínio, com o que dá para resolver dali. */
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
  private readonly dialog = inject(DialogService);

  readonly domain = input.required<string>();

  protected readonly messages = inject(I18n).messages;
  protected readonly looks = LOOKS;
  protected readonly request = injectRequest();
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

  protected labelOf(repair: Repair): string {
    const { resolve, change, turnOn, turnOff } = this.messages().domains.actions;
    if (repair.kind === 'subaddressing') return repair.isOn ? turnOn : turnOff;
    return repair.kind === 'route' && repair.address === null ? change : resolve;
  }

  /** Vale para o e-mail de verdade, e às vezes de outro sistema: sempre pergunta antes. */
  protected async apply(repair: Exclude<Repair, { kind: 'connect' }>): Promise<void> {
    const { common, domains } = this.messages();
    const { title, message } = this.explain(repair);
    const isConfirmed = await this.dialog.confirm({
      title,
      message,
      confirmLabel: domains.actions.confirm,
      cancelLabel: common.cancel,
    });
    if (!isConfirmed) return;
    await this.request.run(() =>
      repair.kind === 'subaddressing'
        ? this.api.changeSubaddressing(this.domain(), repair.isOn)
        : this.api.routeToAndoriko(this.domain(), { address: repair.address, from: repair.from }),
    );
    // Depois de uma falha também: o destino pode ser outro.
    this.diagnosis.reload();
  }

  private explain(repair: Exclude<Repair, { kind: 'connect' }>): {
    title: string;
    message: string;
  } {
    const { route, catchAll, subaddressing } = this.messages().domains.confirm;
    if (repair.kind === 'subaddressing') {
      const texts = repair.isOn ? subaddressing.on : subaddressing.off;
      return { title: texts.title, message: texts.message(this.domain()) };
    }
    return repair.address === null
      ? { title: catchAll.title, message: catchAll.message(repair.today, this.domain()) }
      : { title: route.title(repair.address), message: route.message(repair.today) };
  }
}
