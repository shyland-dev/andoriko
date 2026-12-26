import { MAX_IMPORT_SIZE } from '@andoriko/contracts';

import { fileOf } from '../../testing/file';
import { CompressedFileError, readMessages } from './read-messages';

const SEPARATOR = 'From 123@xxx Thu Dec 24 15:00:00 +0000 2026';

async function readAll(file: File) {
  const read: { text: string | undefined; end: number }[] = [];
  for await (const { bytes, end } of readMessages(file)) {
    read.push({ text: bytes && new TextDecoder().decode(bytes), end });
  }
  return read;
}

describe('readMessages', () => {
  const FIRST = 'Subject: um\r\n\r\nFrom aqui, sem data\r\n>From ali\r\n\r\nFrom longe\r\nfim\r\n';
  const SECOND = 'Subject: dois\n\n>>From x\nação\n';
  const MBOX = `${SEPARATOR}\r\n${FIRST.replace('>From', '>>From')}\r\n${SEPARATOR}\n${SECOND.replace('>>', '>>>')}\n`;

  it.each([1, 7, 64, 100_000])('separa e desfaz as marcas em pedaços de %i', async (chunk) => {
    const read = await readAll(fileOf(MBOX, chunk));
    expect(read.map(({ text }) => text)).toEqual([FIRST, SECOND]);
    expect(read.at(-1)?.end).toBe(new TextEncoder().encode(MBOX).length);
  });

  it('um .eml é uma mensagem só, e um arquivo vazio, nenhuma', async () => {
    expect((await readAll(fileOf(SECOND))).map(({ text }) => text)).toEqual([SECOND]);
    expect(await readAll(fileOf(''))).toEqual([]);
  });

  it('lê a última mesmo sem quebra no fim', async () => {
    const read = await readAll(fileOf(`${SEPARATOR}\nSubject: x\n\nfim`));
    expect(read.map(({ text }) => text)).toEqual(['Subject: x\n\nfim']);
  });

  it('avisa a grande demais e segue para a próxima', async () => {
    const big = `Subject: x\n\n${`${'a'.repeat(9_999)}\n`.repeat(Math.ceil(MAX_IMPORT_SIZE / 10_000))}`;
    const read = await readAll(
      fileOf(`${SEPARATOR}\n${big}\n${SEPARATOR}\n${SECOND.replace('>>', '>>>')}`),
    );
    expect(read.map(({ text }) => text)).toEqual([undefined, SECOND]);
  });

  it.each([
    ['zip', 'PK\u0003\u0004x'],
    ['gzip', String.fromCharCode(0x1f)],
  ])('reconhece um arquivo compactado: %s', async (kind, text) => {
    const file = kind === 'zip' ? fileOf(text) : new File([Uint8Array.of(0x1f, 0x8b, 8)], 'x.tgz');
    await expect(readAll(file)).rejects.toThrow(CompressedFileError);
  });
});
