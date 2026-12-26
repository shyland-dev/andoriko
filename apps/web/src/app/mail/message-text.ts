export interface TextPart {
  text: string;
  /** Presente quando o trecho é um link. */
  href?: string;
}

const LINK = /https?:\/\/[^\s<>"]+/g;
const TRAILING = /[.,;:!?'\])}]+$/;

/** Separa os links do restante. Só `http` e `https`. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(LINK)) {
    // A pontuação no fim da frase não faz parte do endereço.
    const href = match[0].replace(TRAILING, '');
    if (!URL.canParse(href)) continue;
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: href, href });
    end = match.index + href.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

/** Separa a citação do fim (`> ...`) e a linha que a apresenta ("Em ..., Ana escreveu:"). */
export function splitQuote(text: string): { own: string; quote: string } {
  const lines = text.split('\n');
  let start = lines.length;
  while (start > 0 && /^\s*(>|$)/.test(lines[start - 1] ?? '')) start -= 1;
  const hasQuote = lines.slice(start).some((line) => line.trimStart().startsWith('>'));
  if (!hasQuote) return { own: text, quote: '' };
  // A apresentação ocupa até duas linhas e termina em dois-pontos.
  if (lines[start - 1]?.trimEnd().endsWith(':')) {
    start -= 1;
    const previous = lines[start - 1] ?? '';
    if (/^\s*(em|on)\s/i.test(previous) && !/^\s*(em|on)\s/i.test(lines[start] ?? '')) start -= 1;
  }
  const own = lines.slice(0, start).join('\n').trimEnd();
  return own === '' ? { own: text, quote: '' } : { own, quote: lines.slice(start).join('\n') };
}
