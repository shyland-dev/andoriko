/** O que é usado de um socket do Workers. Os testes entram por aqui. */
export type SmtpSocket = Pick<Socket, 'readable' | 'writable' | 'close' | 'startTls'>;

export interface SmtpReply {
  code: number;
  /** Uma por linha, sem o código. */
  lines: string[];
}

/** Fechar não muda nada do que já aconteceu. */
const CLOSE_PATIENCE = 2_000;
const MAX_REPLY = 64 * 1024;
const encoder = new TextEncoder();

async function within<T>(promise: Promise<T>, time: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('O servidor SMTP demorou demais'));
    }, time);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Uma conversa SMTP: um comando, uma resposta. */
export class SmtpConnection {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private readonly writer: WritableStreamDefaultWriter<Uint8Array>;
  private readonly decoder = new TextDecoder();
  private pending = '';
  private readonly socket: SmtpSocket;
  private readonly patience: number;

  constructor(socket: SmtpSocket, patience: number) {
    this.socket = socket;
    this.patience = patience;
    this.reader = (socket.readable as ReadableStream<Uint8Array>).getReader();
    this.writer = (socket.writable as WritableStream<Uint8Array>).getWriter();
  }

  async read(patience = this.patience): Promise<SmtpReply> {
    const lines: string[] = [];
    for (;;) {
      const line = await this.readLine(patience);
      const [, code, separator, text = ''] = /^(\d{3})([ -]?)(.*)$/.exec(line) ?? [];
      if (code === undefined) throw new Error('Resposta SMTP inválida');
      lines.push(text);
      if (separator !== '-') return { code: Number(code), lines };
    }
  }

  async write(text: string): Promise<void> {
    await within(this.writer.write(encoder.encode(text)), this.patience);
  }

  async ask(command: string): Promise<SmtpReply> {
    // Uma quebra de linha abriria outro comando.
    if (/[\r\n]/.test(command)) throw new Error('Comando SMTP inválido');
    await this.write(`${command}\r\n`);
    return this.read();
  }

  /** Depois disso, só a conexão nova vale. */
  secure(): SmtpConnection {
    // O que chegou antes do TLS pode ter sido posto ali por outra pessoa.
    if (this.pending !== '') throw new Error('Resposta SMTP fora de hora');
    this.reader.releaseLock();
    this.writer.releaseLock();
    return new SmtpConnection(this.socket.startTls(), this.patience);
  }

  async close(): Promise<void> {
    await within(this.socket.close(), CLOSE_PATIENCE).catch(() => undefined);
  }

  private async readLine(patience: number): Promise<string> {
    for (;;) {
      const end = this.pending.indexOf('\n');
      if (end !== -1) {
        const line = this.pending.slice(0, end).replace(/\r$/, '');
        this.pending = this.pending.slice(end + 1);
        return line;
      }
      if (this.pending.length > MAX_REPLY) throw new Error('Resposta SMTP grande demais');
      const { done, value } = await within(this.reader.read(), patience);
      if (done) throw new Error('O servidor SMTP encerrou a conexão');
      this.pending += this.decoder.decode(value, { stream: true });
    }
  }
}
