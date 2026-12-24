import { createHash } from 'node:crypto';

import { toBase64Url } from '../src/crypto/encoding';

/** Autenticador de software para os testes: cria uma chave ES256 e assina como um dispositivo. */

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const HAS_CREDENTIAL = 0x40;

const text = (value: string) => new TextEncoder().encode(value);
const sha256 = (value: Uint8Array) => new Uint8Array(createHash('sha256').update(value).digest());
const uint32 = (value: number) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
};

type Cbor = number | string | Uint8Array | Map<number | string, Cbor>;

/** CBOR só com o que o WebAuthn usa aqui. */
function cbor(value: Cbor): Uint8Array {
  const head = (major: number, size: number) => {
    if (size < 24) return Uint8Array.of((major << 5) | size);
    if (size < 256) return Uint8Array.of((major << 5) | 24, size);
    return Uint8Array.of((major << 5) | 25, size >> 8, size & 0xff);
  };
  if (typeof value === 'number') return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value === 'string') return join(head(3, text(value).length), text(value));
  if (value instanceof Uint8Array) return join(head(2, value.length), value);
  return join(head(5, value.size), ...[...value].flatMap(([key, item]) => [cbor(key), cbor(item)]));
}

function join(...parts: Uint8Array[]): Uint8Array {
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

/** O WebCrypto assina em r||s, e o WebAuthn usa DER. */
function toDer(signature: Uint8Array): Uint8Array {
  const integer = (part: Uint8Array) => {
    const start = part.findIndex((byte) => byte !== 0);
    const trimmed = part.slice(start);
    const positive = (trimmed[0] ?? 0) & 0x80 ? join(Uint8Array.of(0), trimmed) : trimmed;
    return join(Uint8Array.of(0x02, positive.length), positive);
  };
  const body = join(integer(signature.slice(0, 32)), integer(signature.slice(32)));
  return join(Uint8Array.of(0x30, body.length), body);
}

export interface DeviceOptions {
  origin?: string;
  domain?: string;
  verified?: boolean;
}

export class TestAuthenticator {
  readonly id = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  private readonly keys: CryptoKeyPair;
  private counter = 0;

  private constructor(keys: CryptoKeyPair) {
    this.keys = keys;
  }

  static async create(): Promise<TestAuthenticator> {
    const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
    return new TestAuthenticator(
      (await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify'])) as CryptoKeyPair,
    );
  }

  async register(challenge: string, options: DeviceOptions = {}) {
    const point = new Uint8Array(
      (await crypto.subtle.exportKey('raw', this.keys.publicKey)) as ArrayBuffer,
    );
    const publicKey = cbor(
      new Map<number, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, point.slice(1, 33)],
        [-3, point.slice(33)],
      ]),
    );
    const id = Uint8Array.from(atob(this.id.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    );
    const authData = join(
      this.header(options, HAS_CREDENTIAL),
      new Uint8Array(16),
      Uint8Array.of(0, id.length),
      id,
      publicKey,
    );
    const attestation = new Map<string, Cbor>([
      ['fmt', 'none'],
      ['attStmt', new Map()],
      ['authData', authData],
    ]);
    return this.credential({
      clientDataJSON: toBase64Url(this.clientData('webauthn.create', challenge, options)),
      attestationObject: toBase64Url(cbor(attestation)),
      transports: ['internal'],
    });
  }

  async signIn(challenge: string, options: DeviceOptions = {}) {
    this.counter += 1;
    const clientData = this.clientData('webauthn.get', challenge, options);
    const authData = this.header(options);
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      this.keys.privateKey,
      join(authData, sha256(clientData)),
    );
    return this.credential({
      clientDataJSON: toBase64Url(clientData),
      authenticatorData: toBase64Url(authData),
      signature: toBase64Url(toDer(new Uint8Array(signature))),
    });
  }

  private credential<T>(response: T) {
    const type = 'public-key' as const;
    return { id: this.id, rawId: this.id, type, clientExtensionResults: {}, response };
  }

  private header({ domain = 'mail.example.com', verified = true }: DeviceOptions, extra = 0) {
    const flags = USER_PRESENT | (verified ? USER_VERIFIED : 0) | extra;
    return join(sha256(text(domain)), Uint8Array.of(flags), uint32(this.counter));
  }

  private clientData(type: string, challenge: string, options: DeviceOptions) {
    const { origin = 'https://mail.example.com' } = options;
    return text(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }
}
