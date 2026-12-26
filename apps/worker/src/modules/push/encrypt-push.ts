const RECORD_SIZE = 4096;
/** Marca o último trecho. O aviso cabe em um só. */
const LAST_RECORD = 2;
const P256 = { name: 'ECDH', namedCurve: 'P-256' };

export interface PushKeys {
  /** Chave pública do navegador, sem compressão. */
  publicKey: Uint8Array<ArrayBuffer>;
  auth: Uint8Array<ArrayBuffer>;
}

/** Sorteados a cada aviso. Só o teste escolhe. */
export interface PushEntropy {
  keys: CryptoKeyPair;
  salt: Uint8Array<ArrayBuffer>;
}

async function createEntropy(): Promise<PushEntropy> {
  const keys = (await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair;
  return { keys, salt: crypto.getRandomValues(new Uint8Array(16)) };
}

const concat = (...parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

async function derive(
  secret: ArrayBuffer | Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  size: number,
): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, size * 8);
}

/** RFC 8291: só o navegador que se inscreveu lê o aviso, e o serviço que o entrega não. */
export async function encryptPush(
  text: string,
  { publicKey, auth }: PushKeys,
  entropy?: PushEntropy,
): Promise<Uint8Array<ArrayBuffer>> {
  const { keys, salt } = entropy ?? (await createEntropy());
  const encoder = new TextEncoder();
  const receiver = await crypto.subtle.importKey('raw', publicKey, P256, false, []);
  const sender = new Uint8Array(
    (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
  );
  // Os tipos do Workers chamam o campo de `$public`, mas o nome é o do padrão.
  const algorithm = { name: 'ECDH', public: receiver } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = await crypto.subtle.deriveBits(algorithm, keys.privateKey, 256);
  const info = concat(encoder.encode('WebPush: info\0'), publicKey, sender);
  const secret = await derive(shared, auth, info, 32);
  const [contentKey, nonce] = await Promise.all([
    derive(secret, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16),
    derive(secret, salt, encoder.encode('Content-Encoding: nonce\0'), 12),
  ]);
  const key = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  const content = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    concat(encoder.encode(text), new Uint8Array([LAST_RECORD])),
  );
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, recordSize, new Uint8Array([sender.length]), sender, new Uint8Array(content));
}
