import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SkeletonComponent } from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import { Mailboxes } from '../../mail/mailboxes';
import { SignatureForm } from './signature-form';

@Component({
  selector: 'app-signatures',
  imports: [SignatureForm, SkeletonComponent],
  templateUrl: './signatures.html',
  styleUrl: './signatures.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Signatures {
  private readonly source = inject(Mailboxes);

  protected readonly messages = inject(I18n).messages;
  protected readonly mailboxes = computed(() => this.source.all());

  constructor() {
    void this.source.refresh();
  }
}
