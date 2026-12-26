import { HttpClient } from '@angular/common/http';
import { DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import {
  pushDeviceRequestSchema,
  pushStateSchema,
  type PushDeviceRequest,
  type PushState,
} from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

import { I18n } from '../i18n/i18n';
import { Session } from '../session/session';
import { PUSH_BROWSER } from './push-browser';

/** `refused`: a permissão existe, mas o navegador não conseguiu se inscrever. */
export type EnableResult = 'on' | 'not_allowed' | 'refused';

const URL_PATH = ['notification', 'data', 'onActionClick', 'default', 'url'];

/** O endereço que o aviso clicado abre. */
function pathOf(click: unknown): string | undefined {
  const value = URL_PATH.reduce<unknown>(
    (item, key) =>
      typeof item === 'object' && item !== null
        ? (item as Record<string, unknown>)[key]
        : undefined,
    click,
  );
  return typeof value === 'string' && value.startsWith('/') ? value : undefined;
}

/** Notificações deste aparelho. Ficam presas à sessão: sair da conta as desliga. */
@Injectable({ providedIn: 'root' })
export class DeviceNotifications {
  private readonly browser = inject(PUSH_BROWSER);
  private readonly http = inject(HttpClient);
  private readonly locale = inject(I18n).locale;
  private readonly session = inject(Session);

  private readonly deviceState = signal<PushState['device']>(null);
  private readonly permissionState = signal(this.browser?.permission());
  private publicKey: string | undefined;

  readonly isSupported = this.browser !== undefined;
  /** O que está ligado aqui. Vazio quando desligado. */
  readonly device = this.deviceState.asReadonly();
  readonly permission = this.permissionState.asReadonly();

  constructor() {
    // O navegador pode ter trocado o endereço, e a pessoa, o idioma.
    effect(() => {
      this.locale();
      if (this.session.user() === undefined || this.browser?.permission() !== 'granted') return;
      // Sem resposta, a próxima abertura tenta de novo.
      this.load().catch(() => undefined);
    });

    const document = inject(DOCUMENT);
    const router = inject(Router);
    inject(SwPush)
      .notificationClicks.pipe(takeUntilDestroyed())
      .subscribe((click) => {
        const path = pathOf(click);
        // O aviso do clique chega a todas as abas, e só uma foi trazida para a frente.
        if (path !== undefined && document.hasFocus()) void router.navigateByUrl(path);
      });
  }

  /** Lê o estado e atualiza o que o servidor sabe deste aparelho. */
  async load(): Promise<void> {
    if (this.browser === undefined) return;
    this.permissionState.set(this.browser.permission());
    const body = await firstValueFrom(this.http.get<unknown>('/api/push'));
    const { device, publicKey } = pushStateSchema.parse(body);
    this.publicKey = publicKey;
    const isAllowed = device !== null && this.browser.permission() === 'granted';
    const subscription = isAllowed ? await (await this.browser.manager()).getSubscription() : null;
    if (device === null || subscription === null) {
      this.deviceState.set(null);
      return;
    }
    const isCurrent = device.endpoint === subscription.endpoint && device.locale === this.locale();
    if (isCurrent) this.deviceState.set(device);
    else await this.save(subscription, device.showsContent);
  }

  /** Pede a permissão, se for preciso. Só funciona a partir de um clique. */
  async enable(): Promise<EnableResult> {
    const { browser, publicKey } = this;
    if (browser === undefined || publicKey === undefined) return 'refused';
    const permission = await browser.requestPermission();
    this.permissionState.set(permission);
    if (permission !== 'granted') return 'not_allowed';
    let subscription: PushSubscription;
    try {
      const manager = await browser.manager();
      // Uma inscrição antiga pode ser de outra chave, e o navegador recusaria a nova.
      await (await manager.getSubscription())?.unsubscribe();
      subscription = await manager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
    } catch {
      return 'refused';
    }
    await this.save(subscription, true);
    return 'on';
  }

  async setShowsContent(showsContent: boolean): Promise<void> {
    const subscription = await (await this.browser?.manager())?.getSubscription();
    if (subscription) await this.save(subscription, showsContent);
    else this.deviceState.set(null);
  }

  async disable(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/push'));
    this.deviceState.set(null);
    const subscription = await (await this.browser?.manager())?.getSubscription();
    // O servidor já não avisa: se o navegador falhar aqui, nada chega.
    await subscription?.unsubscribe().catch(() => undefined);
  }

  private async save(subscription: PushSubscription, showsContent: boolean): Promise<void> {
    const { endpoint, keys } = subscription.toJSON();
    const locale = this.locale();
    const request: PushDeviceRequest = pushDeviceRequestSchema.parse({
      endpoint,
      p256dh: keys?.p256dh,
      auth: keys?.auth,
      showsContent,
      locale,
    });
    await firstValueFrom(this.http.put('/api/push', request));
    this.deviceState.set({ endpoint: request.endpoint, showsContent, locale });
  }
}
