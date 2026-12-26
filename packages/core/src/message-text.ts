const HIDDEN_ELEMENTS = new Set(['head', 'script', 'style', 'template']);
const LINE_BREAKS = new Set(['br', 'p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote']);
const ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  bull: '•',
  copy: '©',
  euro: '€',
  gt: '>',
  hellip: '…',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  nbsp: ' ',
  ndash: '–',
  ordf: 'ª',
  ordm: 'º',
  quot: '"',
  rdquo: '”',
  reg: '®',
  rsquo: '’',
};
/** Sinais que se juntam à letra anterior: `&ccedil;` é `c` com `cedil`. */
const ACCENTS: Record<string, string> = {
  acute: '\u0301',
  cedil: '\u0327',
  circ: '\u0302',
  grave: '\u0300',
  tilde: '\u0303',
  uml: '\u0308',
};

function decodeNamed(name: string): string | undefined {
  const accent = ACCENTS[name.slice(1)];
  if (accent !== undefined) return `${name.charAt(0)}${accent}`.normalize('NFC');
  return ENTITIES[name.toLowerCase()];
}

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi,
    (entity, dec, hex, name) => {
      if (typeof name === 'string') return decodeNamed(name) ?? entity;
      const code = typeof dec === 'string' ? Number(dec) : Number.parseInt(String(hex), 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    },
  );
}

/**
 * Tira só o texto, para a busca e o resumo. Não serve para limpar HTML que vai para a tela.
 * Avança sempre para a frente, para uma mensagem hostil não travar a leitura.
 */
export function htmlToText(html: string): string {
  const lower = html.toLowerCase();
  let text = '';
  let position = 0;
  while (position < html.length) {
    const open = html.indexOf('<', position);
    if (open === -1) {
      text += html.slice(position);
      break;
    }
    text += html.slice(position, open);
    const isComment = html.startsWith('<!--', open);
    const end = html.indexOf(isComment ? '-->' : '>', open);
    if (end === -1) break;
    position = end + (isComment ? 3 : 1);
    if (isComment) continue;

    const tag = /^<\/?([a-z][a-z\d]*)/.exec(lower.slice(open, open + 16))?.[1] ?? '';
    if (LINE_BREAKS.has(tag)) text += '\n';
    if (HIDDEN_ELEMENTS.has(tag) && lower[open + 1] !== '/') {
      const close = lower.indexOf(`</${tag}`, position);
      if (close === -1) break;
      position = close;
    }
  }
  return decodeEntities(text)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim();
}

/** Corta sem partir um caractere que ocupa duas posições, como um emoji. */
export function clip(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const last = text.charCodeAt(maxLength - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? maxLength - 1 : maxLength);
}

/** Começo da mensagem em uma linha, sem os caracteres invisíveis que os boletins usam. */
export function createSnippet(text: string): string {
  const visible = clip(text, 4_000).replace(/[\u00ad\u200b-\u200f\u2060\ufeff]|\u034f/g, '');
  return clip(visible.replace(/\s+/g, ' ').trim(), 200);
}

/**
 * Nome de anexo que pode ser mostrado e baixado. Tira os caracteres que invertem o texto: com
 * eles, `foto\u202Egpj.exe` aparece como `fotoexe.jpg`.
 */
export function cleanFileName(name: string): string {
  const clean = name
    // eslint-disable-next-line no-control-regex -- os caracteres de controle são o alvo
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\\/]/g, '_')
    .trim();
  return clip(clean, 200);
}
