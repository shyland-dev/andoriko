import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import type { PushState } from '@andoriko/contracts';
import { Subject } from 'rxjs';

import { openApp, SIGNED_IN } from '../../testing/open-app';
import { DeviceNotifications } from './device-notifications';
import { PUSH_BROWSER } from './push-browser';

const DEVICE = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/a',
  showsContent: true,
  locale: 'pt-BR' as const,
};
const KEYS = { p256dh: `B${'a'.repeat(86)}`, auth: 'b'.repeat(22) };

async function setUp(
  options: {
    device?: PushState['device'];
    permission?: NotificationPermission;
    answer?: NotificationPermission;
    fails?: boolean;
  } = {},
) {
  const { answer = 'granted', device = null, fails = false } = options;
  const subscription = {
    endpoint: DEVICE.endpoint,
    toJSON: () => ({ endpoint: DEVICE.endpoint, keys: KEYS }),
    unsubscribe: vi.fn(() => Promise.resolve(true)),
  };
  let permission = options.permission ?? 'default';
  const subscribe = vi.fn(() =>
    fails ? Promise.reject(new Error('push service error')) : Promise.resolve(subscription),
  );
  const requestPermission = vi.fn(() => {
    permission = answer;
    return Promise.resolve(permission);
  });
  const clicks = new Subject<unknown>();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: PUSH_BROWSER,
        useValue: {
          permission: () => permission,
          requestPermission,
          manager: () =>
            Promise.resolve({
              getSubscription: () => Promise.resolve(device === null ? null : subscription),
              subscribe,
            }),
        },
      },
    ],
  });
  // O app registra o verdadeiro, que venceria um `provide` comum.
  TestBed.overrideProvider(SwPush, {
    useValue: { isEnabled: true, notificationClicks: clicks },
  });
  const app = await openApp('/settings/appearance', SIGNED_IN);
  const answerState = async (state: PushState['device'] = device) => {
    await vi.waitFor(() => {
      app.http
        .expectOne({ method: 'GET', url: '/api/push' })
        .flush({ publicKey: 'chave', device: state });
    });
    await app.settle();
  };
  /** A página lê o estado ao abrir. */
  const openPage = async () => {
    void app.router.navigateByUrl('/settings/account');
    await vi.waitFor(() => {
      app.http.expectOne('/api/account/sessions').flush({ sessions: [] });
    });
    await answerState();
  };
  const save = () => vi.waitFor(() => app.http.expectOne({ method: 'PUT', url: '/api/push' }));
  return {
    ...app,
    answerState,
    clicks,
    openPage,
    requestPermission,
    save,
    subscribe,
    subscription,
  };
}

describe('notificações do aparelho', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('só pede a permissão no clique, e liga', async () => {
    const app = await setUp();
    await app.openPage();
    expect(app.requestPermission).not.toHaveBeenCalled();
    app.click('Ligar neste aparelho');
    const request = await app.save();
    expect(request.request.body).toEqual({ ...DEVICE, ...KEYS });
    request.flush(null);
    await app.settle();
    expect(app.element.textContent).toContain('Desligar neste aparelho');
  });

  it('desliga no servidor e no navegador', async () => {
    const app = await setUp({ device: DEVICE, permission: 'granted' });
    await app.answerState();
    await app.openPage();
    app.click('Desligar neste aparelho');
    app.http.expectOne({ method: 'DELETE', url: '/api/push' }).flush(null);
    await vi.waitFor(() => {
      expect(app.subscription.unsubscribe).toHaveBeenCalledOnce();
    });
    await app.settle();
    expect(app.element.textContent).toContain('Ligar neste aparelho');
  });

  it('explica quando a pessoa bloqueou', async () => {
    const app = await setUp({ answer: 'denied' });
    await app.openPage();
    app.click('Ligar neste aparelho');
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.textContent).toContain('estão bloqueadas');
    });
    expect(app.subscribe).not.toHaveBeenCalled();
  });

  it('explica quando o navegador não consegue', async () => {
    const app = await setUp({ fails: true });
    await app.openPage();
    app.click('Ligar neste aparelho');
    await vi.waitFor(async () => {
      await app.settle();
      expect(app.element.textContent).toContain('No Brave');
    });
  });

  it('ao abrir, corrige o endereço que o navegador trocou e o idioma', async () => {
    const app = await setUp({ device: DEVICE, permission: 'granted' });
    await app.answerState({
      ...DEVICE,
      endpoint: `${DEVICE.endpoint}-antigo`,
      showsContent: false,
    });
    const request = await app.save();
    expect(request.request.body).toMatchObject({ ...DEVICE, showsContent: false });
    request.flush(null);
  });

  it('sem permissão, não pergunta nada ao servidor ao abrir', async () => {
    const { http } = await setUp();
    http.expectNone('/api/push');
  });

  it('o clique abre a conversa só na aba da frente', async () => {
    const { clicks } = await setUp();
    TestBed.inject(DeviceNotifications);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const click = (url: unknown) => ({
      action: '',
      notification: { title: 'Ana', data: { onActionClick: { default: { url } } } },
    });
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    clicks.next(click('/?thread=1'));
    expect(navigate).not.toHaveBeenCalled();
    focus.mockReturnValue(true);
    clicks.next(click('https://evil.example'));
    clicks.next({ notification: {} });
    expect(navigate).not.toHaveBeenCalled();
    clicks.next(click('/?thread=1'));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/?thread=1');
    TestBed.inject(HttpTestingController).verify();
  });
});
