import type { Config } from '../../config';
import { fromBase64Url, toBase64Url } from '../../crypto/encoding';
import { encryptPush } from './encrypt-push';
import type { PushDevice } from './push.repository';

/** Os serviços aceitam até 24 horas. */
const TOKEN_LIFETIME = 12 * 60 * 60;
/** Um aparelho desligado há mais de um dia não precisa do aviso: a mensagem está na caixa. */
const KEEP_FOR = 24 * 60 * 60;
const PATIENCE = 10_000;

/** `gone`: a pessoa desligou no navegador, e o endereço não vale mais. */
export type PushResult = 'sent' | 'gone' | 'failed';

/** RFC 8292: prova ao serviço que o aviso vem da instalação em que o navegador se inscreveu. */
async function signToken({ appUrl, pushKey }: Config, audience: string): Promise<string> {
  const point = fromBase64Url(pushKey.publicKey);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33)),
    d: pushKey.privateKey,
  };
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['sign']);
  const encode = (value: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  const claims = {
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME,
    sub: appUrl,
  };
  const content = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(content),
  );
  return `${content}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function sendPush(
  config: Config,
  { endpoint, p256dh, auth }: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>,
  content: unknown,
): Promise<PushResult> {
  const [token, body] = await Promise.all([
    signToken(config, new URL(endpoint).origin),
    encryptPush(JSON.stringify(content), {
      publicKey: fromBase64Url(p256dh),
      auth: fromBase64Url(auth),
    }),
  ]);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${token}, k=${config.pushKey.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: KEEP_FOR.toString(),
      Urgency: 'high',
    },
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(PATIENCE),
  });
  await response.body?.cancel();
  if (response.ok) return 'sent';
  if (response.status === 404 || response.status === 410) return 'gone';
  // O endereço do aparelho não vai para o log: quem o tem pode avisar no lugar da instalação.
  console.error(`O serviço de notificações respondeu ${response.status.toString()}`);
  return 'failed';
}
