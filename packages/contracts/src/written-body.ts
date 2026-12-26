import * as z from 'zod';

import './zod-config';

/**
 * Corpo escrito no editor. É uma lista fechada de elementos, e não HTML: o servidor monta o HTML da
 * mensagem a partir dela, e nada que o navegador mande passa direto. O formato é o do ProseMirror.
 */
export const writtenLinkSchema = z
  .string()
  .max(2_000)
  .regex(/^(https?:\/\/|mailto:|tel:)[^\s]+$/i);

const markSchema = z.union([
  z.strictObject({ type: z.enum(['strong', 'em', 'underline', 'strike']) }),
  z.strictObject({
    type: z.literal('link'),
    attrs: z.strictObject({ href: writtenLinkSchema }),
  }),
]);

export const draftAttachmentIdSchema = z.uuid({ version: 'v7' }).brand<'DraftAttachmentId'>();
export type DraftAttachmentId = z.infer<typeof draftAttachmentIdSchema>;

/** Imagens que os programas de e-mail mostram no corpo. As demais vão como anexo. */
export const BODY_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** Largura do texto na maioria dos programas de e-mail. */
export const MAX_IMAGE_WIDTH = 640;

/** Uma imagem que a pessoa pôs no corpo. O arquivo é um anexo do rascunho. */
const imageSchema = z.strictObject({
  type: z.literal('image'),
  attrs: z.strictObject({
    attachmentId: draftAttachmentIdSchema,
    /** Descrição para quem não vê a imagem. */
    alt: z.string().max(1_000),
    width: z.int().min(1).max(MAX_IMAGE_WIDTH),
  }),
  marks: z.array(markSchema).max(5).optional(),
});

const inlineSchema = z.union([
  imageSchema,
  z.strictObject({
    type: z.literal('text'),
    text: z.string().min(1),
    marks: z.array(markSchema).max(5).optional(),
  }),
  z.strictObject({
    type: z.literal('hard_break'),
    marks: z.array(markSchema).max(5).optional(),
  }),
]);
export type WrittenInline = z.infer<typeof inlineSchema>;

interface ListItem {
  type: 'list_item';
  content: WrittenBlock[];
}
export type WrittenBlock =
  | { type: 'paragraph'; content?: WrittenInline[] | undefined }
  | { type: 'blockquote'; content: WrittenBlock[] }
  | { type: 'bullet_list' | 'ordered_list'; content: ListItem[] };

const blockSchema: z.ZodType<WrittenBlock> = z.lazy(() =>
  z.union([
    z.strictObject({ type: z.literal('paragraph'), content: z.array(inlineSchema).optional() }),
    z.strictObject({ type: z.literal('blockquote'), content: z.array(blockSchema).min(1) }),
    z.strictObject({
      type: z.enum(['bullet_list', 'ordered_list']),
      content: z
        .array(
          z.strictObject({ type: z.literal('list_item'), content: z.array(blockSchema).min(1) }),
        )
        .min(1),
    }),
  ]),
);

/** Uma linha do D1 vai até 2 MB, e um caractere ocupa até 3 bytes. */
const MAX_LENGTH = 500_000;

export const writtenBodySchema = z
  .array(blockSchema)
  .refine((body) => JSON.stringify(body).length <= MAX_LENGTH);
export type WrittenBody = z.infer<typeof writtenBodySchema>;

/** Os anexos que aparecem no corpo. */
export function listBodyImages(body: WrittenBody): DraftAttachmentId[] {
  return body.flatMap((block) =>
    block.type === 'paragraph'
      ? (block.content ?? []).flatMap((inline) =>
          inline.type === 'image' ? [inline.attrs.attachmentId] : [],
        )
      : block.type === 'blockquote'
        ? listBodyImages(block.content)
        : block.content.flatMap(({ content }) => listBodyImages(content)),
  );
}
