/**
 * Rede de origem para limitar tentativas. No IPv6 é o prefixo /64, porque um único cliente
 * costuma receber um /64 inteiro e poderia trocar de endereço a cada tentativa.
 */
export function clientNetwork(address: string): string {
  if (!address.includes(':')) return address;
  // IPv4 escrito como IPv6, como ::ffff:192.0.2.1
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);

  const [head = '', tail] = address.toLowerCase().split('::');
  const start = head === '' ? [] : head.split(':');
  const end = tail === undefined || tail === '' ? [] : tail.split(':');
  const missing = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  const groups = [...start, ...missing, ...end].slice(0, 4);
  return `${groups.map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
