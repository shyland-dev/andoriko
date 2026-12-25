import {
  draftAttachmentIdSchema,
  MAX_IMAGE_WIDTH,
  writtenLinkSchema,
  type DraftAttachmentId,
  type WrittenBody,
} from '@andoriko/contracts';
import { Fragment, Schema, Slice, type Node } from 'prosemirror-model';

export interface ImageAttributes {
  attachmentId: DraftAttachmentId;
  alt: string;
  width: number;
}

/** Os mesmos elementos de `writtenBodySchema`: o que não está aqui some ao colar. */
export const editorSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      content: 'inline*',
      group: 'block',
      parseDOM: ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre'].map((tag) => ({ tag })),
      toDOM: () => ['p', 0],
    },
    blockquote: {
      content: 'block+',
      group: 'block',
      defining: true,
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: () => ['blockquote', 0],
    },
    bullet_list: {
      content: 'list_item+',
      group: 'block',
      parseDOM: [{ tag: 'ul' }],
      toDOM: () => ['ul', 0],
    },
    ordered_list: {
      content: 'list_item+',
      group: 'block',
      parseDOM: [{ tag: 'ol' }],
      toDOM: () => ['ol', 0],
    },
    list_item: {
      content: 'paragraph block*',
      defining: true,
      parseDOM: [{ tag: 'li' }],
      toDOM: () => ['li', 0],
    },
    hard_break: {
      inline: true,
      group: 'inline',
      selectable: false,
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br'],
    },
    image: {
      inline: true,
      group: 'inline',
      draggable: true,
      attrs: { attachmentId: {}, alt: { default: '' }, width: {} },
      parseDOM: [
        {
          // Só as da própria mensagem: as de fora não têm arquivo para enviar.
          tag: 'img[data-attachment]',
          getAttrs: (image) => {
            const id = draftAttachmentIdSchema.safeParse(image.getAttribute('data-attachment'));
            const width = Math.round(Number(image.getAttribute('width')));
            if (!id.success || !(width >= 1 && width <= MAX_IMAGE_WIDTH)) return false;
            const alt = image.getAttribute('alt') ?? '';
            return { attachmentId: id.data, alt: alt.slice(0, 1_000), width };
          },
        },
      ],
      toDOM: ({ attrs }) => {
        const { attachmentId, alt, width } = attrs as ImageAttributes;
        return ['img', { 'data-attachment': attachmentId, alt, width: width.toString() }];
      },
    },
    text: { group: 'inline' },
  },
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (link) => {
            const href = writtenLinkSchema.safeParse(link.getAttribute('href'));
            return href.success ? { href: href.data } : false;
          },
        },
      ],
      toDOM: ({ attrs }) => ['a', { href: (attrs as { href: string }).href, rel: 'noopener' }, 0],
    },
    strong: {
      parseDOM: [
        { tag: 'strong' },
        { tag: 'b' },
        { style: 'font-weight', getAttrs: (value) => /^(bold|[6-9]00)$/.test(value) && null },
      ],
      toDOM: () => ['strong', 0],
    },
    em: {
      parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
      toDOM: () => ['em', 0],
    },
    underline: {
      parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
      toDOM: () => ['u', 0],
    },
    strike: {
      parseDOM: [{ tag: 's' }, { tag: 'del' }, { style: 'text-decoration=line-through' }],
      toDOM: () => ['s', 0],
    },
  },
});

/** Sem nada escrito, o editor ainda precisa de um parágrafo onde pôr o cursor. */
export const toDocument = (body: WrittenBody): Node =>
  editorSchema.nodeFromJSON({
    type: 'doc',
    content: body.length > 0 ? body : [{ type: 'paragraph' }],
  });

export const toBody = (document: Node): WrittenBody =>
  (document.toJSON() as { content: WrittenBody }).content;

/** Tira as imagens que não são desta mensagem, copiadas de outra. */
export function keepImages(slice: Slice, isKnown: (id: DraftAttachmentId) => boolean): Slice {
  const clean = (fragment: Fragment): Fragment =>
    Fragment.fromArray(
      fragment.content.flatMap((node) => {
        if (node.type !== editorSchema.nodes.image) return [node.copy(clean(node.content))];
        return isKnown((node.attrs as ImageAttributes).attachmentId) ? [node] : [];
      }),
    );
  return new Slice(clean(slice.content), slice.openStart, slice.openEnd);
}

export const isBlank = (body: WrittenBody): boolean =>
  body.every((block) => block.type === 'paragraph' && (block.content ?? []).length === 0);

/** Completa o que a pessoa escreveu. Devolve `undefined` se não serve de link. */
export function toHref(text: string): string | undefined {
  const value = text.trim();
  const hasScheme = /^(https?:\/\/|mailto:|tel:)/i.test(value);
  const href = hasScheme ? value : `${value.includes('@') ? 'mailto:' : 'https://'}${value}`;
  return /[.:@]/.test(value) ? writtenLinkSchema.safeParse(href).data : undefined;
}
