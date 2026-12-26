const BLOCK = 512;
const encoder = new TextEncoder();

const octal = (value: number, length: number) => `${value.toString(8).padStart(length - 1, '0')}\0`;

/** Cabeçalho USTAR de um arquivo comum. O nome cabe em 100 bytes: vem sempre de ids. */
export function tarHeader(name: string, size: number, time: number): Uint8Array {
  const block = new Uint8Array(BLOCK);
  const write = (text: string, offset: number) => {
    block.set(encoder.encode(text), offset);
  };
  if (encoder.encode(name).length > 100) throw new Error('Nome longo demais para o arquivo');
  write(name, 0);
  write(octal(0o600, 8), 100);
  write(octal(0, 8), 108);
  write(octal(0, 8), 116);
  write(octal(size, 12), 124);
  write(octal(Math.floor(time / 1_000), 12), 136);
  // A soma é feita com o próprio campo cheio de espaços.
  write('        ', 148);
  write('0', 156);
  write('ustar\0', 257);
  write('00', 263);
  const sum = block.reduce((total, byte) => total + byte, 0);
  write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return block;
}

/** O que falta para o conteúdo terminar em um bloco inteiro. */
export const tarPadding = (size: number) => new Uint8Array((BLOCK - (size % BLOCK)) % BLOCK);

/** Dois blocos vazios encerram o arquivo. */
export const TAR_END = new Uint8Array(BLOCK * 2);
