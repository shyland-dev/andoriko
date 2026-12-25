/** Bytes de uma linha de 76 caracteres, o limite em um e-mail. */
const LINE = 57;
/** Múltiplo da linha e de 3: só o último pedaço leva preenchimento. */
const CHUNK = LINE * 512;

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Em pedaços: um anexo grande codificado de uma vez não caberia na memória do Worker. */
export function* encodeBase64(bytes: Uint8Array): Generator<string> {
  for (let start = 0; start < bytes.length; start += CHUNK) {
    yield encode(bytes.subarray(start, start + CHUNK));
  }
}

/** O mesmo, quebrado em linhas. */
export function* encodeBase64Lines(bytes: Uint8Array): Generator<string> {
  for (const chunk of encodeBase64(bytes)) yield chunk.replace(/.{1,76}/g, '$&\r\n');
}
