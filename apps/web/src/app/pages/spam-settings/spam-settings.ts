import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { spamLevelSchema, type Mailbox, type MailboxId, type SpamLevel } from '@andoriko/contracts';
import {
  AlertComponent,
  FormFieldComponent,
  SelectComponent,
  SkeletonComponent,
  SnackbarService,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { MailApi } from '../../mail/mail-api';
import { Mailboxes } from '../../mail/mailboxes';

/** Quanto é preciso para uma mensagem ir sozinha para o spam, em cada caixa. */
@Component({
  selector: 'app-spam-settings',
  imports: [AlertComponent, FormFieldComponent, SelectComponent, SkeletonComponent],
  templateUrl: './spam-settings.html',
  styleUrl: './spam-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpamSettings {
  private readonly api = inject(MailApi);
  private readonly source = inject(Mailboxes);
  private readonly snackbar = inject(SnackbarService);
  /** O que a pessoa escolheu e ainda não voltou do servidor. */
  private readonly chosen = signal<ReadonlyMap<MailboxId, SpamLevel>>(new Map());

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly mailboxes = computed(() =>
    this.source.all()?.map((mailbox) => ({
      ...mailbox,
      spamLevel: this.chosen().get(mailbox.id) ?? mailbox.spamLevel,
    })),
  );
  protected readonly levels = computed(() =>
    spamLevelSchema.options.map((value) => ({
      value,
      label: this.messages().spamSettings.levels[value],
    })),
  );

  constructor() {
    void this.source.refresh();
  }

  protected async save({ id, name, spamLevel }: Mailbox, value: unknown): Promise<void> {
    const level = spamLevelSchema.parse(value);
    if (level === spamLevel) return;
    this.chosen.update((chosen) => new Map(chosen).set(id, level));
    const { ok } = await this.request.run(() => this.api.saveSpamLevel(id, level));
    if (ok) {
      this.snackbar.show(this.messages().spamSettings.saved(name), { intent: 'success' });
      await this.source.refresh();
    }
    // Se não salvou, volta a mostrar o que vale.
    this.chosen.update((chosen) => new Map([...chosen].filter(([mailbox]) => mailbox !== id)));
  }
}
