const LINE_FEED = 0x0a;
const QUOTE = 0x3e;
const FROM = [0x46, 0x72, 0x6f, 0x6d, 0x20];
const PREFIX = Uint8Array.of(QUOTE);
/** Um começo de linha que ainda pode virar um separador. */
const MAY_BE_SEPARATOR = /^>*(?:F|Fr|Fro|From)?$/;
const MAX_HELD = 100;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Linha que abre cada mensagem, com a hora em UTC. */
export function mboxSeparator(address: string, time: number): string {
  const date = new Date(time);
  const day = `${DAYS[date.getUTCDay()] ?? ''} ${MONTHS[date.getUTCMonth()] ?? ''}`;
  const clock = date.toISOString().slice(11, 19);
  const sender = /^[\x21-\x7e]+$/.test(address) ? address : 'MAILER-DAEMON';
  return `From ${sender} ${day} ${date.getUTCDate().toString().padStart(2)} ${clock} ${date.getUTCFullYear().toString()}\n`;
}

function joinBytes(first: Uint8Array, second: Uint8Array): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(first.length + second.length);
  joined.set(first);
  joined.set(second, first.length);
  return joined;
}

/**
 * Marca com `>` as linhas de uma mensagem que pareceriam o começo de outra, na variante `mboxrd`:
 * quem lê tira um `>` e tem a mensagem igual. Recebe os pedaços na ordem, cortados em qualquer
 * lugar.
 */
export class MboxEscaper {
  private held = new Uint8Array();
  private isLineStart = true;

  push(chunk: Uint8Array): Uint8Array[] {
    const data = joinBytes(this.held, chunk);
    const pieces: Uint8Array[] = [];
    let written = 0;
    // Procurar um byte só é bem mais rápido do que andar linha por linha.
    for (let found = data.indexOf(FROM[0] ?? 0); found !== -1;) {
      if (FROM.every((byte, index) => data[found + index] === byte)) {
        let start = found;
        while (start > 0 && data[start - 1] === QUOTE) start -= 1;
        if (start === 0 ? this.isLineStart : data[start - 1] === LINE_FEED) {
          pieces.push(data.subarray(written, start), PREFIX);
          written = start;
        }
      }
      found = data.indexOf(FROM[0] ?? 0, found + 1);
    }

    const lastLine = data.lastIndexOf(LINE_FEED) + 1;
    const rest = data.slice(lastLine, lastLine + MAX_HELD + 1);
    this.isLineStart =
      (lastLine > 0 || this.isLineStart) &&
      rest.length <= MAX_HELD &&
      MAY_BE_SEPARATOR.test(new TextDecoder().decode(rest));
    this.held = this.isLineStart ? rest : new Uint8Array();
    pieces.push(data.subarray(written, data.length - this.held.length));
    return pieces.filter(({ length }) => length > 0);
  }

  /** O fim da mensagem, com a linha em branco que a separa da próxima. */
  end(): Uint8Array {
    const isOpen = !this.isLineStart || this.held.length > 0;
    return joinBytes(this.held, new TextEncoder().encode(isOpen ? '\n\n' : '\n'));
  }
}
