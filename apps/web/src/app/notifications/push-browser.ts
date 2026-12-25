import { DOCUMENT, inject, InjectionToken } from '@angular/core';
import { SwPush } from '@angular/service-worker';

/** O que o navegador oferece para notificações. */
export interface PushBrowser {
  permission: () => NotificationPermission;
  /** Precisa vir de um clique. */
  requestPermission: () => Promise<NotificationPermission>;
  manager: () => Promise<Pick<PushManager, 'getSubscription' | 'subscribe'>>;
}

/** Vazio onde não há suporte, como no iPhone com o app aberto pelo Safari. */
export const PUSH_BROWSER = new InjectionToken<PushBrowser | undefined>('PUSH_BROWSER', {
  factory: () => {
    const { isEnabled } = inject(SwPush);
    const view = inject(DOCUMENT).defaultView;
    if (!isEnabled || view === null || !('PushManager' in view && 'Notification' in view)) {
      return undefined;
    }
    return {
      permission: () => Notification.permission,
      requestPermission: () => Notification.requestPermission(),
      manager: async () => (await view.navigator.serviceWorker.ready).pushManager,
    };
  },
});
