// O Node 26 tem um localStorage próprio, vazio sem configuração, que esconde o do jsdom.
declare const jsdom: { window: Window };

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: jsdom.window.localStorage,
});
