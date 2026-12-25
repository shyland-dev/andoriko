import type { WrittenBlock, WrittenBody } from '@andoriko/contracts';

function clean(block: WrittenBlock): WrittenBlock {
  if (block.type === 'blockquote') return { ...block, content: withoutImages(block.content) };
  if (block.type !== 'paragraph') {
    const items = block.content.map((item) => ({ ...item, content: withoutImages(item.content) }));
    return { ...block, content: items };
  }
  const content = block.content?.filter(({ type }) => type !== 'image') ?? [];
  return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
}

/** O mesmo texto, sem as imagens. */
export const withoutImages = (body: WrittenBody): WrittenBody => body.map(clean);
