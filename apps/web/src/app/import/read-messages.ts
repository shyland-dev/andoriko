import { MAX_IMPORT_SIZE } from '@andoriko/contracts';

export interface FileMessage {
  /** Vazio se a mensagem passa do limite. */
  bytes: Uint8Array<ArrayBuffer> | undefined;
  /** Até onde o arquivo já foi lido. */
  end: number;
}

/** O arquivo está comprimido, como o Google Takeout entrega. */
export class CompressedFileError extends Error {}

const LINE_FEED = 0x0a;
const RETURN = 0x0d;
const QUOTE = 0x3e;
const F = 0x46;
/** Uma linha de separação tem data e hora. Sem isso, é texto de uma mensagem. */
const SEPARATOR = /^From \S+\s.*\d\d:\d\d.*\d{4}\s*$/;
const QUOTED = /^>+From /;
const MAX_LINE = 1_000;

function joinBytes(pieces: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(pieces.reduce((total, { length }) => total + length, 0));
  let offset = 0;
  for (const piece of pieces) {
    joined.set(piece, offset);
    offset += piece.length;
  }
  return joined;
}

const lineOf = (data: Uint8Array, start: number, end: number) =>
  new TextDecoder().decode(data.subarray(start, Math.min(end, start + MAX_LINE)));

/** Junta os pedaços de uma mensagem, sem guardar mais do que o limite. */
class MessageBuffer {
  private pieces: Uint8Array[] = [];
  private size = 0;

  push(piece: Uint8Array): void {
    this.size += piece.length;
    if (this.size > MAX_IMPORT_SIZE) this.pieces = [];
    else if (piece.length > 0) this.pieces.push(piece);
  }

  /** `undefined` se não há nada, e `bytes` vazio se passou do limite. */
  take(end: number): FileMessage | undefined {
    const { pieces, size } = this;
    [this.pieces, this.size] = [[], 0];
    if (size === 0) return undefined;
    if (size > MAX_IMPORT_SIZE) return { bytes: undefined, end };
    const bytes = joinBytes(pieces);
    // A linha em branco antes do próximo separador não é da mensagem.
    const blank = bytes.at(-2) === RETURN ? 2 : 1;
    const isBlank = bytes.at(-1) === LINE_FEED && bytes.at(-1 - blank) === LINE_FEED;
    return { bytes: isBlank ? bytes.slice(0, -blank) : bytes, end };
  }
}

async function* readMbox(file: File): AsyncGenerator<FileMessage> {
  const buffer = new MessageBuffer();
  const reader = file.stream().getReader();
  let rest: Uint8Array = new Uint8Array();
  let offset = 0;
  let isAfterBlank = true;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const data = joinBytes([rest, value]);
    let kept = 0;
    let start = 0;
    for (let end = data.indexOf(LINE_FEED); end !== -1; end = data.indexOf(LINE_FEED, start)) {
      if (data[start] === F && isAfterBlank && SEPARATOR.test(lineOf(data, start, end))) {
        buffer.push(data.subarray(kept, start));
        const message = buffer.take(offset + start);
        if (message !== undefined) yield message;
        kept = end + 1;
      } else if (data[start] === QUOTE && QUOTED.test(lineOf(data, start, end))) {
        buffer.push(data.subarray(kept, start));
        kept = start + 1;
      }
      isAfterBlank = end === start || (end === start + 1 && data[start] === RETURN);
      start = end + 1;
    }
    buffer.push(data.subarray(kept, start));
    rest = data.subarray(start);
    offset += start;
  }
  buffer.push(rest);
  const last = buffer.take(file.size);
  if (last !== undefined) yield last;
}

/** As mensagens de um `.mbox` ou `.eml`, uma por vez: o arquivo pode ter muitos GB. */
export async function* readMessages(file: File): AsyncGenerator<FileMessage> {
  const start = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const isZip = start[0] === 0x50 && start[1] === 0x4b;
  const isGzip = start[0] === 0x1f && start[1] === 0x8b;
  if (isZip || isGzip) throw new CompressedFileError(file.name);
  if (new TextDecoder().decode(start) === 'From ') {
    yield* readMbox(file);
    return;
  }
  if (file.size === 0) return;
  const fits = file.size <= MAX_IMPORT_SIZE;
  yield {
    bytes: fits ? new Uint8Array(await file.arrayBuffer()) : undefined,
    end: file.size,
  };
}
