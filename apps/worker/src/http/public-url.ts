/** Nomes que só existem dentro de uma rede. */
const PRIVATE_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid)$/;
/** O `URL` já converte as outras escritas de IPv4, como `0x7f.1`, para esta. */
const IP_ADDRESS = /^(\d+(\.\d+){3}|\[.*\])$/;

/**
 * Endereço que veio de fora e pode ser buscado pelo Worker: HTTPS, na porta padrão, em um host com
 * nome público. `http:` vira `https:`.
 */
export function parsePublicUrl(value: string, base?: URL): URL | undefined {
  if (!URL.canParse(value, base)) return undefined;
  const url = new URL(value, base);
  if (url.protocol === 'http:') url.protocol = 'https:';
  const host = url.hostname.replace(/\.$/, '');
  const isPublic =
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    host.includes('.') &&
    !IP_ADDRESS.test(host) &&
    !PRIVATE_NAME.test(host);
  return isPublic ? url : undefined;
}
