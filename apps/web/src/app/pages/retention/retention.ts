import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  RETENTION_DAYS,
  retentionFolderSchema,
  type Mailbox,
  type RetentionDays,
  type RetentionFolder,
} from '@andoriko/contracts';
import {
  AlertComponent,
  DialogService,
  FormFieldComponent,
  SelectComponent,
  SkeletonComponent,
  SnackbarService,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { MailApi } from '../../mail/mail-api';
import { Mailboxes } from '../../mail/mailboxes';

const NEVER = 'never';
const keyOf = ({ id }: Mailbox, folder: RetentionFolder) => `${id}:${folder}`;

/** Em quanto tempo a lixeira e o spam de cada caixa se esvaziam. */
@Component({
  selector: 'app-retention',
  imports: [AlertComponent, FormFieldComponent, SelectComponent, SkeletonComponent],
  templateUrl: './retention.html',
  styleUrl: './retention.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Retention {
  private readonly api = inject(MailApi);
  private readonly dialog = inject(DialogService);
  private readonly snackbar = inject(SnackbarService);
  private readonly source = inject(Mailboxes);
  /** O que a pessoa escolheu e ainda não voltou do servidor. */
  private readonly chosen = signal<ReadonlyMap<string, RetentionDays>>(new Map());

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly mailboxes = computed(() =>
    this.source.all()?.map((mailbox) => ({
      mailbox,
      folders: retentionFolderSchema.options.map((folder) => {
        const chosen = this.chosen().get(keyOf(mailbox, folder));
        const days = chosen === undefined ? mailbox.retention[folder] : chosen;
        return { folder, value: days?.toString() ?? NEVER };
      }),
    })),
  );
  protected readonly periods = computed(() => {
    const { never, days } = this.messages().retention;
    return [
      { value: NEVER, label: never },
      ...RETENTION_DAYS.map((total) => ({ value: total.toString(), label: days(total) })),
    ];
  });

  constructor() {
    void this.source.refresh();
  }

  protected async save(mailbox: Mailbox, folder: RetentionFolder, value: unknown): Promise<void> {
    const days = RETENTION_DAYS.find((total) => total.toString() === value) ?? null;
    if (days === mailbox.retention[folder]) return;
    const key = keyOf(mailbox, folder);
    this.chosen.update((chosen) => new Map(chosen).set(key, days));
    if (await this.confirmAndSave(mailbox, folder, days)) {
      const { saved } = this.messages().retention;
      this.snackbar.show(saved(mailbox.name), { intent: 'success' });
      await this.source.refresh();
    }
    // Se não salvou, volta a mostrar o que vale.
    this.chosen.update((chosen) => new Map([...chosen].filter(([other]) => other !== key)));
  }

  private async confirmAndSave(
    { id, name }: Mailbox,
    folder: RetentionFolder,
    days: RetentionDays,
  ): Promise<boolean> {
    if (days !== null) {
      const preview = await this.request.run(() => this.api.previewRetention(id, { folder, days }));
      if (!preview.ok) return false;
      const texts = this.messages().retention;
      const isAccepted =
        preview.value === 0 ||
        (await this.dialog.confirm({
          title: texts.confirmTitle(preview.value),
          message: texts.confirmMessage[folder](preview.value, name, days),
          intent: 'danger',
          confirmLabel: texts.confirm,
          cancelLabel: this.messages().common.cancel,
        }));
      if (!isAccepted) return false;
    }
    return (await this.request.run(() => this.api.saveRetention(id, { folder, days }))).ok;
  }
}
