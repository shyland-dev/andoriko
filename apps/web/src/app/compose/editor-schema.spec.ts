import { writtenBodySchema } from '@andoriko/contracts';
import { DOMParser, Slice } from 'prosemirror-model';

import { editorSchema, isBlank, keepImages, toBody, toDocument, toHref } from './editor-schema';

function paste(html: string) {
  const element = document.createElement('div');
  element.innerHTML = html;
  return toBody(DOMParser.fromSchema(editorSchema).parse(element));
}

describe('editor', () => {
  it('tudo que ele produz é aceito pela API', () => {
    const body = paste(
      '<h1>Título</h1><p><b><i><u><s>a</s></u></i></b> <a href="https://a.co">b</a><br>c</p>' +
        '<blockquote><p>d</p></blockquote><ul><li>e<ol><li>f</li></ol></li></ul><p></p>',
    );
    expect(writtenBodySchema.parse(body)).toEqual(body);
    expect(toBody(toDocument(body))).toEqual(body);
  });

  it('descarta ao colar o que a mensagem não aceita', () => {
    const body = paste(
      '<p onclick="x()">a<script>x()</script><img src="https://a.co/x.png">' +
        '<a href="javascript:x()">b</a></p><table><tr><td>c</td></tr></table>',
    );
    expect(writtenBodySchema.safeParse(body).success).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/script|img|link/);
  });

  it('aceita a imagem da própria mensagem e descarta a de outra', () => {
    const id = '019b4d5e-0003-7000-8000-000000000001';
    const body = paste(`<p>a<img data-attachment="${id}" width="320" alt="Vista">b</p>`);
    expect(writtenBodySchema.parse(body)).toEqual(body);
    expect(JSON.stringify(body)).toContain(id);

    const slice = new Slice(toDocument(body).content, 0, 0);
    expect(keepImages(slice, () => true).eq(slice)).toBe(true);
    expect(JSON.stringify(keepImages(slice, () => false))).not.toContain(id);
    expect(JSON.stringify(paste('<p><img data-attachment="x" width="9"></p>'))).not.toMatch(
      /img|image/,
    );
  });

  it('reconhece o corpo vazio', () => {
    expect(isBlank([])).toBe(true);
    expect(isBlank(toBody(toDocument([])))).toBe(true);
    expect(isBlank(paste('<p>a</p>'))).toBe(false);
  });

  it.each([
    ['example.com/a', 'https://example.com/a'],
    ['http://example.com', 'http://example.com'],
    ['ana@example.com', 'mailto:ana@example.com'],
    ['javascript:alert(1)', 'https://javascript:alert(1)'],
    ['nada', undefined],
    ['a b.com', undefined],
  ])('completa o link %s', (text, href) => {
    expect(toHref(text)).toBe(href);
  });
});
