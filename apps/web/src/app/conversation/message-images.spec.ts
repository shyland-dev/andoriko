import type { ImageSource } from '../mail/message-html';
import { loadImages } from './message-images';

function remote(name: string): ImageSource {
  return { kind: 'remote', url: `https://example.com/${name}` };
}

describe('loadImages', () => {
  it('lê uma vez a imagem repetida e conta as que falham', async () => {
    const read = vi.fn((source: ImageSource) =>
      source.kind === 'remote' && source.url.endsWith('b')
        ? Promise.reject(new Error('falhou'))
        : Promise.resolve('data:'),
    );
    const onLoaded = vi.fn();
    const images = [remote('a'), remote('b'), remote('a'), { kind: 'attachment', contentId: 'x' }];
    const failed = await loadImages(
      images as ImageSource[],
      'remote',
      read,
      onLoaded,
      new AbortController().signal,
    );
    expect(failed).toBe(1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(onLoaded.mock.calls).toEqual([[[0, 2], 'data:']]);
  });

  it('lê no máximo quatro ao mesmo tempo e para quando a mensagem fecha', async () => {
    const closing = new AbortController();
    const release: (() => void)[] = [];
    const read = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release.push(() => {
            resolve('data:');
          });
        }),
    );
    const images = Array.from({ length: 10 }, (_, index) => remote(index.toString()));
    const loading = loadImages(images, 'remote', read, vi.fn(), closing.signal);
    expect(read).toHaveBeenCalledTimes(4);
    closing.abort();
    release.forEach((done) => {
      done();
    });
    await loading;
    expect(read).toHaveBeenCalledTimes(4);
  });
});
