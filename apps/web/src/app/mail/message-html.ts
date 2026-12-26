import DOMPurify from 'dompurify';

/** De onde vem uma imagem da mensagem. */
export type ImageSource =
  /** Anexo da própria mensagem, pelo `Content-ID`. */
  { kind: 'attachment'; contentId: string } | { kind: 'remote'; url: string };

export interface CleanMessage {
  /** Documento pronto para o iframe. As imagens vêm sem endereço, com `data-image` = posição. */
  html: string;
  images: ImageSource[];
  /** Não há texto nem imagem para mostrar. */
  isEmpty: boolean;
  hasQuote: boolean;
  /** Tem cores próprias: fica sobre fundo claro, como quem escreveu viu. */
  hasOwnColors: boolean;
}

/** Aparência do texto que não define a própria. Vem dos tokens, já calculados. */
export interface MessageStyle {
  /** Igual ao do iframe: diferente, o navegador pinta um fundo opaco. */
  colorScheme: 'light' | 'dark';
  color: string;
  linkColor: string;
  fontSize: string;
  fontFamily: string;
}

/** Terceira barreira: mesmo que algo passe pela limpeza e pelo sandbox, nada sai do documento. */
const POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

const INLINE_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i;
const LINK = /^(https?:|mailto:|tel:)/i;
const OWN_COLORS = 'style, [bgcolor], [color], [text], [style*="color" i], [style*="background" i]';
const QUOTE =
  '.gmail_quote, .gmail_quote_container, .yahoo_quoted, blockquote[type="cite"], #divRplyFwdMsg, #appendonsend';
/** O Outlook não envolve a resposta: marca só onde ela começa. */
const QUOTE_START = '#divRplyFwdMsg, #appendonsend';
const FORWARDED = /^[\s>]*-{3,}\s*(forwarded|mensagem encaminhada|encaminhada)/i;

function classifyImage(image: Element): ImageSource | 'inline' | undefined {
  const source = image.getAttribute('src')?.trim() ?? '';
  if (INLINE_IMAGE.test(source)) return 'inline';
  if (/^cid:/i.test(source)) {
    return { kind: 'attachment', contentId: decodeContentId(source.slice(4)) };
  }
  const url = source.startsWith('//') ? `https:${source}` : source;
  // Imagem de 1 ponto só serve para avisar que a mensagem foi aberta: não carrega nunca.
  const isPixel = ['width', 'height'].some((name) =>
    /^\s*[01](px)?\s*$/i.test(image.getAttribute(name) ?? ''),
  );
  return /^https?:/i.test(url) && !isPixel ? { kind: 'remote', url } : undefined;
}

function decodeContentId(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function markQuote(body: HTMLElement): boolean {
  const start = body.querySelector(QUOTE);
  if (start === null || FORWARDED.test(start.textContent)) return false;
  const quoted = [start];
  if (start.matches(QUOTE_START)) {
    for (let next = start.nextElementSibling; next; next = next.nextElementSibling) {
      quoted.push(next);
    }
  }
  const rest = body.cloneNode(true) as HTMLElement;
  rest.querySelectorAll('style').forEach((style) => {
    style.remove();
  });
  const visibleLength = rest.textContent.trim().length;
  const quotedLength = quoted.reduce((total, item) => total + item.textContent.trim().length, 0);
  // Sem nada escrito além da citação, escondê-la deixaria a mensagem vazia.
  if (quotedLength === 0 || visibleLength <= quotedLength) return false;
  quoted.forEach((item) => {
    item.classList.add('andoriko-quote');
  });
  return true;
}

/** Limpa o HTML recebido. Nada é buscado: quem mostra decide que imagens carregar. */
export function cleanMessage(html: string): CleanMessage {
  const root = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      ...['form', 'input', 'button', 'select', 'textarea', 'option', 'dialog'],
      ...['audio', 'video', 'source', 'track', 'template', 'slot'],
    ],
    FORBID_ATTR: ['srcset', 'ping', 'poster', 'background', 'autofocus', 'tabindex', 'accesskey'],
  }) as HTMLElement;
  const body = root.querySelector('body') ?? root;

  const images: ImageSource[] = [];
  for (const image of root.querySelectorAll('img')) {
    const source = classifyImage(image);
    if (source === 'inline') continue;
    image.removeAttribute('src');
    if (source === undefined) {
      image.remove();
      continue;
    }
    image.setAttribute('data-image', images.length.toString());
    images.push(source);
  }
  for (const link of root.querySelectorAll('a, area')) {
    const href = link.getAttribute('href')?.trim() ?? '';
    link.removeAttribute('target');
    if (!LINK.test(href)) {
      link.removeAttribute('href');
      continue;
    }
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
    // O texto do link pode mentir: ao parar em cima, aparece o destino.
    link.setAttribute('title', href);
  }
  const hasOwnColors = root.querySelector(OWN_COLORS) !== null;
  const texts = body.cloneNode(true) as HTMLElement;
  texts.querySelectorAll('style').forEach((style) => {
    style.remove();
  });
  const isEmpty = texts.textContent.trim() === '' && body.querySelector('img') === null;
  return { hasQuote: markQuote(body), isEmpty, html: root.innerHTML, images, hasOwnColors };
}

/** Junta a mensagem limpa com a política e a aparência. */
export function buildDocument({ html, hasOwnColors }: CleanMessage, style: MessageStyle): string {
  const colors = hasOwnColors
    ? 'color-scheme: light; background-color: white; color: black;'
    : `color-scheme: ${style.colorScheme}; background-color: transparent; color: ${style.color};`;
  const link = hasOwnColors ? '' : `a { color: ${style.linkColor}; }`;
  return `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="referrer" content="no-referrer">
<meta charset="utf-8">
<style>
html { ${colors} font-family: ${style.fontFamily.replaceAll('<', '')}; font-size: ${style.fontSize}; line-height: 1.5; overflow-wrap: anywhere; }
body { margin: 0; padding: ${hasOwnColors ? '0.75em' : '0'}; }
img { max-width: 100%; }
img:not([height]) { height: auto; }
pre { white-space: pre-wrap; }
${link}
</style>
</head>${html}<style>
html, body { height: auto !important; min-height: 0 !important; max-height: none !important; }
html { overflow-x: auto !important; overflow-y: hidden !important; }
body { overflow: visible !important; position: static !important; }
img[data-image]:not([src]) { display: none !important; }
html:not(.show-quote) .andoriko-quote { display: none !important; }
</style></html>`;
}
