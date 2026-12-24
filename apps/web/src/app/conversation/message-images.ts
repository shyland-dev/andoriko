import type { ImageSource } from '../mail/message-html';

/** Vários pedidos ao mesmo tempo, sem ocupar todas as conexões do navegador. */
const PARALLEL = 4;

/**
 * Lê as imagens pedidas e avisa a cada uma. A mesma imagem usada em vários lugares é lida uma vez.
 * Devolve quantas falharam.
 */
export async function loadImages(
  images: readonly ImageSource[],
  kind: ImageSource['kind'],
  read: (source: ImageSource) => Promise<string>,
  onLoaded: (positions: readonly number[], url: string) => void,
  signal: AbortSignal,
): Promise<number> {
  const waiting = new Map<string, { source: ImageSource; positions: number[] }>();
  images.forEach((source, position) => {
    if (source.kind !== kind) return;
    const key = source.kind === 'remote' ? source.url : source.contentId;
    const same = waiting.get(key);
    if (same) same.positions.push(position);
    else waiting.set(key, { source, positions: [position] });
  });

  let failed = 0;
  const queue = waiting.values();
  const work = async () => {
    for (const { source, positions } of queue) {
      if (signal.aborted) return;
      try {
        onLoaded(positions, await read(source));
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return failed;
}
