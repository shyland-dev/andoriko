const encoder = new TextEncoder();
const ALGORITHM = 'AWS4-HMAC-SHA256';

export interface AwsKey {
  accessKeyId: string;
  secretKey: string;
  region: string;
  service: string;
}

export interface AwsRequest {
  method: string;
  /** Sem parâmetros: a assinatura não os inclui. */
  url: URL;
  /** Com o nome em minúsculas. */
  headers: Record<string, string>;
  /** SHA-256 do corpo. */
  bodyHash: ArrayBuffer;
}

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function hmac(key: BufferSource, text: string): Promise<ArrayBuffer> {
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  const imported = await crypto.subtle.importKey('raw', key, algorithm, false, ['sign']);
  return crypto.subtle.sign('HMAC', imported, encoder.encode(text));
}

/** Os cabeçalhos do pedido, com a assinatura da AWS (Signature Version 4). A chave secreta não vai. */
export async function signAwsRequest(
  { accessKeyId, secretKey, region, service }: AwsKey,
  { method, url, headers, bodyHash }: AwsRequest,
  now: Date,
): Promise<Record<string, string>> {
  const time = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const day = time.slice(0, 8);
  const sent = { ...headers, 'x-amz-date': time };
  const signed = Object.entries({ ...sent, host: url.host }).sort(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([name]) => name).join(';');
  const request = [
    method,
    url.pathname,
    '',
    ...signed.map(([name, value]) => `${name}:${value}`),
    '',
    names,
    toHex(bodyHash),
  ].join('\n');

  const scope = [day, region, service, 'aws4_request'];
  const requestHash = await crypto.subtle.digest('SHA-256', encoder.encode(request));
  const text = [ALGORITHM, time, scope.join('/'), toHex(requestHash)].join('\n');
  let key: BufferSource = encoder.encode(`AWS4${secretKey}`);
  for (const part of scope) key = await hmac(key, part);
  const signature = toHex(await hmac(key, text));
  const credential = `${accessKeyId}/${scope.join('/')}`;
  return {
    ...sent,
    authorization: `${ALGORITHM} Credential=${credential}, SignedHeaders=${names}, Signature=${signature}`,
  };
}
