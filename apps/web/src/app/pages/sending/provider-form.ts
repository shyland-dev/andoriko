import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  type OnInit,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  sendProviderKindSchema,
  sendProviderRequestSchema,
  type SendingDomain,
  type SendProviderKind,
  type SmtpPort,
} from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  FormFieldComponent,
  InputComponent,
  SegmentedComponent,
  SegmentedItemComponent,
} from '@shyland-dev/ui';

import { PasswordField } from '../../forms/password-field';
import { readyToSend } from '../../forms/ready-to-send';
import { injectRequest } from '../../forms/request';
import { matchesSchema } from '../../forms/schema-validator';
import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';
import { PROVIDER_NAMES } from './provider-names';
import { SendingApi } from './sending-api';

const [, , SES, SMTP] = sendProviderRequestSchema.options;
const PROVIDERS = sendProviderKindSchema.options.map((kind) => ({
  kind,
  name: PROVIDER_NAMES[kind],
}));

/** Escolhe por onde um domínio envia. */
@Component({
  selector: 'app-provider-form',
  imports: [
    AlertComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    PasswordField,
    ReactiveFormsModule,
    SegmentedComponent,
    SegmentedItemComponent,
    SettingsSection,
  ],
  templateUrl: './provider-form.html',
  styleUrl: './provider-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderForm implements OnInit {
  private readonly api = inject(SendingApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly domain = input.required<SendingDomain>();

  protected readonly messages = inject(I18n).messages;
  protected readonly providers = PROVIDERS;
  protected readonly ports: readonly [SmtpPort, SmtpPort] = [465, 587];
  protected readonly request = injectRequest();
  protected readonly saved = signal(false);
  /** O que vale agora no servidor. */
  protected readonly current = linkedSignal(() => this.domain().provider.kind);
  protected readonly kind = linkedSignal(() => this.domain().provider.kind);
  protected readonly credentialLabel = computed(() => {
    const { apiKey, secretKey, password } = this.messages().sendingDomains;
    const kind = this.kind();
    return kind === 'resend' ? apiKey : kind === 'ses' ? secretKey : password;
  });
  protected readonly form = inject(NonNullableFormBuilder).group({
    region: ['', matchesSchema(SES.shape.region)],
    accessKeyId: ['', matchesSchema(SES.shape.accessKeyId)],
    host: ['', matchesSchema(SMTP.shape.host)],
    port: [this.ports[0]],
    username: ['', matchesSchema(SMTP.shape.username)],
    credential: ['', matchesSchema(SMTP.shape.credential)],
  });

  ngOnInit(): void {
    const { provider } = this.domain();
    if (provider.kind === 'smtp') {
      const { host, port, username } = provider;
      this.form.patchValue({ host, port, username });
    }
    if (provider.kind === 'ses') {
      const { region, accessKeyId } = provider;
      this.form.patchValue({ region, accessKeyId });
    }
    this.selectKind(provider.kind);
  }

  protected selectKind(kind: SendProviderKind): void {
    this.kind.set(kind);
    this.saved.set(false);
    this.request.clear();
    const { region, accessKeyId, host, port, username, credential } = this.form.controls;
    // Um campo desligado não conta na validação.
    for (const [owner, controls] of [
      ['ses', [region, accessKeyId]],
      ['smtp', [host, port, username]],
    ] as const) {
      for (const control of controls) {
        if (kind === owner) control.enable();
        else control.disable();
      }
    }
    if (kind === 'cloudflare') credential.disable();
    else credential.enable();
    // A chave de um provedor não serve no outro, e não pode ir para ele por engano.
    credential.reset();
  }

  protected async submit(): Promise<void> {
    const kind = this.kind();
    // Um formulário com todos os campos desligados nunca é válido.
    const isReady = kind === 'cloudflare' || readyToSend(this.form, this.host);
    if (this.request.sending() || !isReady) return;
    this.saved.set(false);
    const fields = kind === 'cloudflare' ? {} : this.form.value;
    const provider = sendProviderRequestSchema.parse({ kind, ...fields });
    const { domain } = this.domain();
    const result = await this.request.run(() => this.api.save(domain, provider));
    if (!result.ok) return;
    this.form.controls.credential.reset();
    this.current.set(kind);
    this.saved.set(true);
  }
}
