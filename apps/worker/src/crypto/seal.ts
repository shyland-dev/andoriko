import { fromBase64Url, toBase64Url } from './encoding';

const IV_BYTES = 12;

function importKey(encryptionKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', fromBase64Url(encryptionKey), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}

/** O contexto diz a quem o valor pertence: um valor copiado para outra linha do banco não abre. */
function parameters(iv: Uint8Array<ArrayBuffer>, context: string) {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) };
}

/** Cifra com AES-256-GCM. O resultado leva o IV junto. */
export async function seal(
  value: Uint8Array<ArrayBuffer>,
  encryptionKey: string,
  context: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await importKey(encryptionKey);
  const sealed = await crypto.subtle.encrypt(parameters(iv, context), key, value);
  return toBase64Url(Uint8Array.of(...iv, ...new Uint8Array(sealed)));
}

/** Falha se a chave, o contexto ou o conteúdo não forem os originais. */
export async function unseal(
  sealed: string,
  encryptionKey: string,
  context: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = fromBase64Url(sealed);
  const key = await importKey(encryptionKey);
  const value = await crypto.subtle.decrypt(
    parameters(bytes.slice(0, IV_BYTES), context),
    key,
    bytes.slice(IV_BYTES),
  );
  return new Uint8Array(value);
}
