const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
/** Tabelas e intervalo de reinício: o que o decodificador usa além do quadro e das varreduras. */
const TABLES = [0xc4, 0xdb, 0xdd];
const RESTART_INTERVAL = 0xdd;
/** Baseline, estendido e progressivo com Huffman: o que os navegadores gravam e abrem. */
const FRAMES = [0xc0, 0xc1, 0xc2];

const isMetadata = (marker: number) => (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
/** Dentro da varredura, `FF00` é um byte da imagem e `FFD0` a `FFD7` marcam reinícios. */
const isScanData = (next: number) => next === 0 || (next >= 0xd0 && next <= 0xd7);

function isSquareFrame(segment: Uint8Array, maxSide: number): boolean {
  const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  if (segment.length < 10) return false;
  const [precision, height, width, components] = [
    view.getUint8(4),
    view.getUint16(5),
    view.getUint16(7),
    view.getUint8(9),
  ];
  return (
    precision === 8 &&
    height === width &&
    width > 0 &&
    width <= maxSide &&
    (components === 1 || components === 3) &&
    segment.length === 10 + 3 * components
  );
}

/**
 * Refaz um JPEG só com o que desenha a imagem. Local, data, aparelho, miniatura, comentário e o que
 * vier depois do fim ficam de fora. Devolve `undefined` se não for um JPEG quadrado de até `maxSide`
 * pontos.
 */
export function cleanJpeg(bytes: Uint8Array, maxSide: number): Uint8Array<ArrayBuffer> | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== START) return undefined;
  const kept = [bytes.subarray(0, 2)];
  let hasFrame = false;
  let hasScan = false;
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    // O padrão permite repetir o FF antes de um marcador.
    while (bytes[offset + 1] === 0xff) offset += 1;
    const marker = bytes[offset + 1];
    if (marker === undefined) return undefined;
    if (marker === END) {
      if (!hasScan) return undefined;
      return joinBytes([...kept, bytes.subarray(offset, offset + 2)]);
    }

    const size = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    let end = offset + 2 + size;
    if (size < 2 || end > bytes.length) return undefined;
    if (FRAMES.includes(marker)) {
      if (hasFrame || !isSquareFrame(bytes.subarray(offset, end), maxSide)) return undefined;
      hasFrame = true;
    } else if (marker === SCAN) {
      if (!hasFrame) return undefined;
      hasScan = true;
      while (end < bytes.length && (bytes[end] !== 0xff || isScanData(bytes[end + 1] ?? 0xff))) {
        end += 1;
      }
    } else if (marker === RESTART_INTERVAL && size !== 4) {
      // O tamanho é fixo: o que sobrasse seria um lugar para esconder dados.
      return undefined;
    } else if (!TABLES.includes(marker) && !isMetadata(marker)) {
      return undefined;
    }
    if (!isMetadata(marker)) kept.push(bytes.subarray(offset, end));
    offset = end;
  }
  return undefined;
}

function joinBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((total, { length }) => total + length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}
