import type {
  DraftAttachmentId,
  WrittenBlock,
  WrittenBody,
  WrittenInline,
} from '@andoriko/contracts';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
export const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (char) => ENTITIES[char] ?? char);

const TAGS = { strong: 'strong', em: 'em', underline: 'u', strike: 's' } as const;

/** Sem isto, o HTML juntaria os espaços seguidos que a pessoa escreveu. */
export const keepSpaces = (text: string) =>
  text.replace(/^ | {2}/g, (spaces) => spaces.replace(' ', '&nbsp;'));

/** Liga a imagem do corpo ao arquivo que vai na mensagem. */
export const contentIdOf = (id: DraftAttachmentId) => `${id}@andoriko`;

function contentToHtml(inline: WrittenInline): string {
  switch (inline.type) {
    case 'text':
      return keepSpaces(escapeHtml(inline.text));
    case 'hard_break':
      return '<br>';
    case 'image': {
      const { attachmentId, alt, width } = inline.attrs;
      // O Outlook ignora o estilo e só respeita o atributo de largura.
      return (
        `<img src="cid:${contentIdOf(attachmentId)}" alt="${escapeHtml(alt)}" ` +
        `width="${width.toString()}" style="max-width:100%;height:auto">`
      );
    }
  }
}

function inlineToHtml(inline: WrittenInline): string {
  return (inline.marks ?? []).reduceRight(
    (inner, mark) =>
      mark.type === 'link'
        ? `<a href="${escapeHtml(mark.attrs.href)}">${inner}</a>`
        : `<${TAGS[mark.type]}>${inner}</${TAGS[mark.type]}>`,
    contentToHtml(inline),
  );
}

/** Medidas em `px`: é o que os programas de e-mail entendem. */
export const QUOTE_STYLE = 'margin:0 0 0 8px;border-left:2px solid #cccccc;padding-left:12px';

function blockToHtml(block: WrittenBlock): string {
  switch (block.type) {
    case 'paragraph':
      // `div`, e não `p`: cada programa de e-mail dá ao `p` uma margem diferente.
      return `<div>${block.content?.map(inlineToHtml).join('') ?? '<br>'}</div>`;
    case 'blockquote':
      return `<blockquote style="${QUOTE_STYLE}">${renderHtml(block.content)}</blockquote>`;
    case 'bullet_list':
    case 'ordered_list': {
      const tag = block.type === 'bullet_list' ? 'ul' : 'ol';
      const items = block.content.map(({ content }) => `<li>${renderHtml(content)}</li>`);
      return `<${tag}>${items.join('')}</${tag}>`;
    }
  }
}

/** O único lugar que monta o HTML do que sai. Só usa os elementos da lista fechada do contrato. */
export function renderHtml(body: WrittenBody): string {
  return body.map(blockToHtml).join('');
}

/** Além disso, o recuo só cresceria sem ajudar a ler. */
const MAX_INDENT = 10;

function inlineToText(inline: WrittenInline): string {
  if (inline.type === 'hard_break') return '\n';
  if (inline.type === 'image') return inline.attrs.alt === '' ? '' : `[${inline.attrs.alt}]`;
  const link = inline.marks?.find((mark) => mark.type === 'link');
  if (link === undefined) return inline.text;
  const { href } = link.attrs;
  const isSame = [href, href.replace(/^(mailto|tel):/i, '')].includes(inline.text);
  return isSame ? inline.text : `${inline.text} (${href})`;
}

function toLines(body: WrittenBody, depth: number): string[] {
  const indent = (lines: string[], first: string, rest: string) =>
    depth > MAX_INDENT
      ? lines
      : lines.map((line, index) => `${index === 0 ? first : rest}${line}`.trimEnd());
  return body.flatMap((block) => {
    switch (block.type) {
      case 'paragraph':
        return (block.content ?? []).map(inlineToText).join('').split('\n');
      case 'blockquote':
        return indent(toLines(block.content, depth + 1), '> ', '> ');
      case 'bullet_list':
      case 'ordered_list':
        return block.content.flatMap(({ content }, index) => {
          const marker = block.type === 'bullet_list' ? '- ' : `${(index + 1).toString()}. `;
          return indent(toLines(content, depth + 1), marker, ' '.repeat(marker.length));
        });
    }
  });
}

/** A mesma mensagem, para quem lê só texto. */
export function renderText(body: WrittenBody): string {
  return toLines(body, 0).join('\n').trimEnd();
}
