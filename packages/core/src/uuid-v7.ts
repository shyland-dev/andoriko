const RANDOM_BYTES = 10;
const MAX_TIMESTAMP = 2 ** 48 - 1;

/**
 * Monta um UUIDv7 (RFC 9562): ordena por tempo sem expor contagem.
 * A hora e os bytes aleatórios vêm de quem chama, porque este pacote não conhece a plataforma.
 */
export function createUuidV7(timestamp: number, random: Uint8Array): string {
  if (!Number.isInteger(timestamp) || timestamp < 0 || timestamp > MAX_TIMESTAMP) {
    throw new RangeError('timestamp deve ser um inteiro em milissegundos de até 48 bits');
  }
  if (random.length !== RANDOM_BYTES) {
    throw new RangeError(`random deve ter ${RANDOM_BYTES.toString()} bytes`);
  }

  const time = timestamp.toString(16).padStart(12, '0');
  const tail = Array.from(random, (byte, index) => {
    if (index === 0) return 0x70 | (byte & 0x0f); // versão 7
    if (index === 2) return 0x80 | (byte & 0x3f); // variante
    return byte;
  })
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

  return [time.slice(0, 8), time.slice(8), tail.slice(0, 4), tail.slice(4, 8), tail.slice(8)].join(
    '-',
  );
}
