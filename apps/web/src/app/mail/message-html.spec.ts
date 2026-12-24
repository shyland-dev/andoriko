import { buildDocument, cleanMessage, type MessageStyle } from './message-html';

const STYLE: MessageStyle = {
  colorScheme: 'dark',
  color: 'black',
  linkColor: 'blue',
  fontSize: '16px',
  fontFamily: 'sans-serif',
};

function parse(html: string): Document {
  return new DOMParser().parseFromString(buildDocument(cleanMessage(html), STYLE), 'text/html');
}

describe('cleanMessage', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg><script>alert(1)</script></svg>',
    '<math><mtext><style><img src=x onerror=alert(1)></style></mtext></math>',
    '<iframe src="https://example.com"></iframe>',
    '<object data="https://example.com"></object>',
    '<embed src="https://example.com">',
    '<link rel="stylesheet" href="https://example.com/a.css">',
    '<meta http-equiv="refresh" content="0;url=https://example.com">',
    '<base href="https://example.com/">',
    '<form action="https://example.com"><input name="senha"></form>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" java&#10;script:alert(1)">x</a>',
    '<a href="data:text/html,x">x</a>',
    '<a href="/api/session">x</a>',
    '<a ping="https://example.com" href="https://example.com">x</a>',
    '<video poster="https://example.com/a.png" src="https://example.com/a.mp4"></video>',
    '<table background="https://example.com/a.png"><tr><td>x</td></tr></table>',
    '<body onload="alert(1)">x</body>',
  ])('tira o perigo de %s', (html) => {
    const document = parse(`<p>Oi</p>${html}`);
    const risky = 'script, svg, math, iframe, object, embed, link, base, form, input, video';
    expect(document.querySelector(risky)).toBeNull();
    expect(document.querySelectorAll('meta[http-equiv]')).toHaveLength(1);
    for (const element of document.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        expect(name).not.toMatch(/^on|^(ping|poster|background|srcset|action)$/);
        if (name === 'href') expect(value).toMatch(/^https:/);
        if (name === 'src') expect(value).toMatch(/^data:image\//);
      }
    }
  });

  it('a política vem antes de qualquer conteúdo da mensagem', () => {
    const { head } = parse('<head><style>p{color:red}</style></head><p>Oi</p>');
    expect(head.firstElementChild?.getAttribute('content')).toContain("default-src 'none'");
  });

  it('tira o endereço das imagens e diz de onde cada uma vem', () => {
    const { html, images } = cleanMessage(
      '<img src="https://example.com/a.png" srcset="https://example.com/b.png 2x"><img src="cid:foto%401"><img src="//example.com/c.png"><img src="data:image/png;base64,AA">',
    );
    expect(images).toEqual([
      { kind: 'remote', url: 'https://example.com/a.png' },
      { kind: 'attachment', contentId: 'foto@1' },
      { kind: 'remote', url: 'https://example.com/c.png' },
    ]);
    expect(html).not.toContain('example.com');
    expect(html).toContain('data:image/png;base64,AA');
  });

  it('mantém os atributos de layout', () => {
    const { html } = cleanMessage(
      '<table width="600" align="center" bgcolor="#eeeeee" cellpadding="0"><tr><td>x</td></tr></table>',
    );
    expect(html).toContain('<table width="600" align="center" bgcolor="#eeeeee" cellpadding="0">');
  });

  it('nunca oferece a imagem de rastreio', () => {
    expect(cleanMessage('<img width="1" height="1" src="https://example.com/x">').images).toEqual(
      [],
    );
  });

  it('abre links fora, com o destino à vista', () => {
    const link = parse('<a href="https://falso.example" target="_top">banco.example</a>');
    expect(link.querySelector('a')?.outerHTML).toBe(
      '<a href="https://falso.example" target="_blank" rel="noopener noreferrer" title="https://falso.example">banco.example</a>',
    );
  });

  it.each([
    ['<p>Ok</p><div class="gmail_quote"><blockquote>Antes</blockquote></div>', 1],
    ['<p>Ok, combinado</p><div id="divRplyFwdMsg">De: Ana</div><div>Antes</div>', 2],
  ])('recolhe a citação de %s', (html, total) => {
    expect(cleanMessage(html).hasQuote).toBe(true);
    expect(parse(html).querySelectorAll('.andoriko-quote')).toHaveLength(total);
  });

  it.each([
    '<div class="gmail_quote">Só a citação</div>',
    '<p>Veja</p><div class="gmail_quote">---------- Forwarded message ---------<br>Oi</div>',
    '<p>Sem citação</p>',
  ])('mostra inteira %s', (html) => {
    expect(cleanMessage(html).hasQuote).toBe(false);
  });

  it('sabe quando a mensagem traz as próprias cores', () => {
    expect(cleanMessage('<p style="COLOR: #111">Oi</p>').hasOwnColors).toBe(true);
    expect(cleanMessage('<p><b>Oi</b></p>').hasOwnColors).toBe(false);
  });
});
