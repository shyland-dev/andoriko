import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import type { MailboxId } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { Compact } from '../../compact';
import { injectRequest } from '../../forms/request';
import { startDownload } from '../../forms/start-download';
import { I18n } from '../../i18n/i18n';
import { Mailboxes } from '../../mail/mailboxes';

/** Leva embora as mensagens de uma caixa. */
@Component({
  selector: 'app-export-mail',
  imports: [
    AlertComponent,
    ButtonComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SkeletonComponent,
  ],
  templateUrl: './export-mail.html',
  styleUrl: './export-mail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportMail {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly source = inject(Mailboxes);

  protected readonly messages = inject(I18n).messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly mailboxes = this.source.all;
  protected readonly request = injectRequest();

  constructor() {
    void this.source.refresh();
  }

  protected async download(id: MailboxId): Promise<void> {
    const url = `/api/mailboxes/${id}/export`;
    // O link não sabe pedir a identidade: este pedido confere antes.
    const { ok } = await this.request.run(() => firstValueFrom(this.http.post(url, null)));
    if (ok) startDownload(this.document, url);
  }
}
