import { TestBed } from '@angular/core/testing';
import { LIVE_CHANGED, LIVE_HIDDEN, LIVE_PING, LIVE_PONG, LIVE_VISIBLE } from '@andoriko/contracts';

import { FakeSocket } from '../../testing/fake-socket';
import { Live, OPEN_SOCKET } from './live';

describe('Live', () => {
  let sockets: FakeSocket[];
  let live: Live;
  let isHidden: boolean;

  const last = () => {
    const socket = sockets.at(-1);
    if (socket === undefined) throw new Error('Nenhuma conexão');
    return socket;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    isHidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => isHidden);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: OPEN_SOCKET,
          useValue: () => {
            const socket = new FakeSocket();
            sockets.push(socket);
            return socket;
          },
        },
      ],
    });
    live = TestBed.inject(Live);
    live.start();
    last().open();
    vi.advanceTimersByTime(500);
  });

  afterEach(() => {
    live.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('diz ao servidor se está à vista', () => {
    expect(last().sent).toEqual([LIVE_VISIBLE]);
    isHidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(last().sent.at(-1)).toBe(LIVE_HIDDEN);
  });

  it('junta avisos seguidos em um', () => {
    const before = live.changes();
    last().receive(LIVE_CHANGED);
    last().receive(LIVE_CHANGED);
    vi.advanceTimersByTime(500);
    expect(live.changes()).toBe(before + 1);
  });

  it('com a aba escondida, avisa só na volta', () => {
    const before = live.changes();
    isHidden = true;
    last().receive(LIVE_CHANGED);
    vi.advanceTimersByTime(5_000);
    expect(live.changes()).toBe(before);
    isHidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(500);
    expect(live.changes()).toBe(before + 1);
  });

  it('reconecta cada vez mais devagar e, ao voltar, manda ler de novo', () => {
    const before = live.changes();
    last().close();
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
    last().close();
    vi.advanceTimersByTime(900);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1_100);
    expect(sockets).toHaveLength(3);
    last().open();
    vi.advanceTimersByTime(500);
    expect(live.changes()).toBe(before + 1);
  });

  it('troca a conexão que parou de responder', () => {
    vi.advanceTimersByTime(30_000);
    expect(last().sent).toEqual([LIVE_VISIBLE, LIVE_PING]);
    last().receive(LIVE_PONG);
    vi.advanceTimersByTime(20_000);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(10_000 + 10_000 + 1_000);
    expect(sockets).toHaveLength(2);
  });

  it('com a rede de volta, não espera', () => {
    last().close();
    window.dispatchEvent(new Event('online'));
    expect(sockets).toHaveLength(2);
  });

  it('para ao sair', () => {
    live.stop();
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
    expect(last().readyState).toBe(WebSocket.CLOSED);
  });
});
