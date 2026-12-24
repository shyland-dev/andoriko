export type CheckResult = 'pass' | 'fail' | 'none';

export interface Authentication {
  spf: CheckResult;
  dkim: CheckResult;
  dmarc: CheckResult;
}

function summarize(results: string[]): CheckResult {
  // Uma assinatura DKIM válida basta, mesmo que outra tenha falhado.
  if (results.includes('pass')) return 'pass';
  return results.some((result) => result === 'fail' || result === 'softfail') ? 'fail' : 'none';
}

/**
 * Separa os resultados sem se enganar com `;` entre aspas ou em comentário: ali pode haver texto
 * escolhido por quem enviou, como o endereço de origem. Devolve `[]` se algo ficar sem fechar.
 */
function splitResults(header: string): string[] {
  const parts: string[] = [];
  let part = '';
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < header.length; index += 1) {
    const char = header.charAt(index);
    if (char === '\\' && (quoted || depth > 0)) index += 1;
    else if (char === '"' && depth === 0) quoted = !quoted;
    else if (quoted) continue;
    else if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (depth === 0 && char === ';') {
      parts.push(part);
      part = '';
    } else if (depth === 0) part += char;
    if (depth < 0) return [];
  }
  return quoted || depth > 0 ? [] : [...parts, part];
}

/**
 * Lê o `Authentication-Results` (RFC 8601). Só vale o cabeçalho escrito pelo servidor que recebeu a
 * mensagem: quem envia pode incluir um falso.
 */
export function parseAuthentication(header: string, trustedServer: string): Authentication {
  const [server = '', ...checks] = splitResults(header);
  const trusted = server.trim().split(/\s+/)[0]?.toLowerCase() === trustedServer;
  const resultsOf = (method: string) =>
    summarize(
      (trusted ? checks : []).flatMap((check) => {
        const [name, result] = (check.trim().split(/\s+/)[0] ?? '').toLowerCase().split('=');
        return name === method && result !== undefined ? [result] : [];
      }),
    );
  return { spf: resultsOf('spf'), dkim: resultsOf('dkim'), dmarc: resultsOf('dmarc') };
}
