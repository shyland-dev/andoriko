import type { WrittenBody, WrittenInline } from '@andoriko/contracts';
import { describe, expect, it } from 'vitest';

import { renderHtml, renderText } from './render-body';

const text = (value: string, ...marks: ('strong' | 'em')[]): WrittenInline => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
});
const link = (value: string, href: string): WrittenInline => ({
  type: 'text',
  text: value,
  marks: [{ type: 'link', attrs: { href } }],
});
const line = (...content: WrittenInline[]) => ({ type: 'paragraph' as const, content });

const BODY: WrittenBody = [
  line(text('Oi, '), text('Bia', 'strong', 'em')),
  { type: 'paragraph' },
  {
    type: 'ordered_list',
    content: [
      { type: 'list_item', content: [line(text('um'))] },
      {
        type: 'list_item',
        content: [
          line(text('dois')),
          { type: 'bullet_list', content: [{ type: 'list_item', content: [line(text('a'))] }] },
        ],
      },
    ],
  },
  { type: 'blockquote', content: [line(text('citado'), { type: 'hard_break' }, text('fim'))] },
];

describe('corpo escrito', () => {
  it('vira HTML', () => {
    expect(renderHtml(BODY)).toBe(
      '<div>Oi, <strong><em>Bia</em></strong></div><div><br></div>' +
        '<ol><li><div>um</div></li><li><div>dois</div><ul><li><div>a</div></li></ul></li></ol>' +
        '<blockquote style="margin:0 0 0 8px;border-left:2px solid #cccccc;padding-left:12px">' +
        '<div>citado<br>fim</div></blockquote>',
    );
  });

  it('vira texto', () => {
    expect(renderText(BODY)).toBe('Oi, Bia\n\n1. um\n2. dois\n   - a\n> citado\n> fim');
  });

  it('nada do que a pessoa escreve vira marcação', () => {
    const html = renderHtml([
      line(text('<img src=x onerror=alert(1)> & "a"'), link('x', 'https://a.co/"><script>')),
    ]);
    expect(html).toBe(
      '<div>&lt;img src=x onerror=alert(1)&gt; &amp; &quot;a&quot;' +
        '<a href="https://a.co/&quot;&gt;&lt;script&gt;">x</a></div>',
    );
  });

  it('mantém os espaços e só repete o endereço do link quando ele não está no texto', () => {
    expect(renderHtml([line(text('  a   b'))])).toBe('<div>&nbsp; a&nbsp;  b</div>');
    expect(
      renderText([line(link('site', 'https://a.co'), text(' '), link('a@b.co', 'mailto:a@b.co'))]),
    ).toBe('site (https://a.co) a@b.co');
  });
});
