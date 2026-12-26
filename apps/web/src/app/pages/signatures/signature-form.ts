import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { signatureSchema, type Mailbox, type WrittenBody } from '@andoriko/contracts';
import { AlertComponent, ButtonComponent } from '@shyland-dev/ui';

import { isBlank } from '../../compose/editor-schema';
import { RichText } from '../../compose/rich-text';
import { injectRequest } from '../../forms/request';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { MailApi } from '../../mail/mail-api';
import { Mailboxes } from '../../mail/mailboxes';

/** A assinatura da pessoa em uma caixa. */
@Component({
  selector: 'app-signature-form',
  imports: [AlertComponent, ButtonComponent, RichText, SettingsSection],
  templateUrl: './signature-form.html',
  styleUrl: './signature-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignatureForm {
  private readonly api = inject(MailApi);
  private readonly mailboxes = inject(Mailboxes);

  readonly mailbox = input.required<Mailbox>();

  protected readonly messages = inject(I18n).messages;
  protected readonly request = injectRequest();
  protected readonly saved = signal(false);
  private readonly isTooLong = signal(false);
  protected readonly error = computed(() =>
    this.isTooLong() ? this.messages().signatures.tooLong : this.request.error(),
  );
  /** As contagens das caixas mudam sozinhas, e não podem trocar o que a pessoa está escrevendo. */
  private readonly body = linkedSignal<Mailbox['id'], WrittenBody>({
    source: () => this.mailbox().id,
    computation: () => this.mailbox().signature,
  });

  protected change(body: WrittenBody): void {
    this.body.set(body);
    this.saved.set(false);
    this.isTooLong.set(false);
  }

  protected async save(): Promise<void> {
    if (this.request.sending()) return;
    this.saved.set(false);
    const body = this.body();
    const signature = signatureSchema.safeParse(isBlank(body) ? [] : body);
    this.isTooLong.set(!signature.success);
    if (!signature.success) return;
    const { id } = this.mailbox();
    const result = await this.request.run(() => this.api.saveSignature(id, signature.data));
    if (!result.ok) return;
    this.saved.set(body === this.body());
    await this.mailboxes.refresh();
  }
}
