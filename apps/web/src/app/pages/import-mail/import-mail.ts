import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { ImportFolder, MailboxId } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  FileDropzoneComponent,
  FormFieldComponent,
  IconComponent,
  ProgressComponent,
  SelectComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { injectRequest } from '../../forms/request';
import { I18n } from '../../i18n/i18n';
import { MailImport } from '../../import/mail-import';
import { formatSize } from '../../mail/format-size';
import { Mailboxes } from '../../mail/mailboxes';

/** Os primeiros bastam para entender o que houve. */
const SHOWN_PROBLEMS = 20;

/** Traz mensagens de outro serviço para uma caixa. */
@Component({
  selector: 'app-import-mail',
  imports: [
    AlertComponent,
    ButtonComponent,
    FileDropzoneComponent,
    FormFieldComponent,
    IconComponent,
    ProgressComponent,
    SelectComponent,
    SkeletonComponent,
  ],
  templateUrl: './import-mail.html',
  styleUrl: './import-mail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportMail {
  private readonly source = inject(Mailboxes);
  private readonly mailImport = inject(MailImport);
  private readonly chosenMailbox = signal<MailboxId | undefined>(undefined);

  private readonly i18n = inject(I18n);

  protected readonly messages = this.i18n.messages;
  protected readonly removeLabel = ({ name }: File) => this.messages().importMail.remove(name);
  protected readonly removedText = ({ name }: File) => this.messages().importMail.removed(name);
  protected readonly formatSize = (bytes: number) => formatSize(bytes, this.i18n.locale());
  protected readonly request = injectRequest();
  protected readonly files = signal<File[]>([]);
  protected readonly folder = signal<ImportFolder>('archive');
  protected readonly mailboxes = this.source.all;
  protected readonly mailbox = computed(() => {
    const list = this.mailboxes() ?? [];
    return list.find(({ id }) => id === this.chosenMailbox()) ?? list[0];
  });
  protected readonly mailboxOptions = computed(() =>
    (this.mailboxes() ?? []).map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly folderOptions = computed(() => {
    const { archive, inbox } = this.messages().importMail.folders;
    return [
      { value: 'archive', label: archive },
      { value: 'inbox', label: inbox },
    ];
  });
  protected readonly isRunning = computed(
    () => this.mailImport.progress()?.status === 'running' || this.request.sending(),
  );
  protected readonly progress = computed(() => {
    const progress = this.mailImport.progress();
    if (progress === undefined) return undefined;
    const texts = this.messages().importMail;
    const { counts, mailbox, problems, read, reason, status, total } = progress;
    return {
      status,
      percent: total === 0 ? 100 : Math.floor((read / total) * 100),
      heading: texts.status[status](mailbox),
      reason: reason && texts.reasons[reason],
      counts: [
        texts.imported(counts.imported),
        ...(counts.duplicate > 0 ? [texts.duplicate(counts.duplicate)] : []),
        ...(counts.skipped > 0 ? [texts.skipped(counts.skipped)] : []),
        ...(counts.draft > 0 ? [texts.draft(counts.draft)] : []),
        ...(problems.length > 0 ? [texts.problems(problems.length)] : []),
      ],
      problems: problems
        .slice(0, SHOWN_PROBLEMS)
        .map(({ file, position, problem }) => texts.problem[problem](position, file)),
    };
  });

  constructor() {
    void this.source.refresh();
  }

  protected setMailbox(value: unknown): void {
    this.chosenMailbox.set(value as MailboxId);
  }

  protected setFolder(value: unknown): void {
    this.folder.set(value as ImportFolder);
  }

  protected async start(): Promise<void> {
    const mailbox = this.mailbox();
    const files = this.files();
    if (mailbox === undefined || files.length === 0) return;
    const { ok } = await this.request.run(() =>
      this.mailImport.start({ mailbox, files, folder: this.folder() }),
    );
    if (ok) this.files.set([]);
  }

  protected cancel(): void {
    this.mailImport.cancel();
  }
}
