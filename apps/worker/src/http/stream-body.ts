import { toLoggableError } from '../db/loggable-error';

export type Write = (bytes: Uint8Array) => Promise<void>;

/**
 * Uma resposta escrita aos poucos, sem passar inteira pela memória. Se `produce` falha, a resposta
 * é cortada, para o navegador não dar o arquivo como completo. `finished` vai no `waitUntil`.
 */
export function streamBody(
  description: string,
  produce: (writable: WritableStream<Uint8Array>, write: Write) => Promise<void>,
): { body: ReadableStream<Uint8Array>; finished: Promise<void> } {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const write: Write = async (bytes) => {
    const writer = writable.getWriter();
    await writer.write(bytes);
    writer.releaseLock();
  };
  const finished = produce(writable, write)
    .then(() => writable.close())
    .catch(async (error: unknown) => {
      console.error(`Falha ao baixar ${description}`, toLoggableError(error));
      await writable.abort(error).catch(() => undefined);
    });
  return { body: readable, finished };
}
