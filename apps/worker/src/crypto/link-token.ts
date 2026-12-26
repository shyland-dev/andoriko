import { fromBase64Url, toBase64Url } from './encoding';

const encode = (text: string) => new TextEncoder().encode(text);

/** Uma chave só para isto, derivada da chave da instalação. */
async function deriveKey(encryptionKey: string): Promise<CryptoKey> {
  const secret = fromBase64Url(encryptionKey);
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encode('link-token') },
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify'],
  );
}

/** Quem tem o link prova que ele foi criado aqui. `subject` diz a que ele dá acesso. */
export async function createLinkToken(subject: string, encryptionKey: string): Promise<string> {
  const key = await deriveKey(encryptionKey);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(subject))));
}

/** Compara em tempo constante. */
export async function isLinkToken(
  token: string,
  subject: string,
  encryptionKey: string,
): Promise<boolean> {
  const key = await deriveKey(encryptionKey);
  return crypto.subtle.verify('HMAC', key, fromBase64Url(token), encode(subject));
}
