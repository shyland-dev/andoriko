import { describe, expect, it } from 'vitest';

import {
  cleanFileName,
  clip,
  createSnippet,
  formatReferences,
  htmlToText,
  isRiskyFile,
  parseAuthentication,
  parseMessageIds,
} from './index';

describe('htmlToText', () => {
  it('separa os blocos e ignora o que não aparece', () => {
    const html = `<head><title>x</title></head><STYLE>p{}</STYLE><!-- <p>nada</p> -->
      <p>Ol&aacute;&nbsp;&#233; <b>voc&ecirc;</b></p><div>A &amp; B<br>C &lt;d&gt;</div><script>x()</script>`;
    expect(htmlToText(html)).toBe('Olá é você\nA & B\nC <d>');
  });

  it.each(['<', '<!--', '<style>', '<a ', '&', '<script>x</scrip'])(
    'termina rápido com "%s" repetido',
    (part) => {
      const start = Date.now();
      htmlToText(part.repeat(200_000));
      expect(Date.now() - start).toBeLessThan(1_000);
    },
  );

  it('decodifica letras acentuadas e mantém o que não conhece', () => {
    expect(htmlToText('A&Ccedil;&Atilde;O a&ccedil;&atilde;o &naoexiste; &uml;')).toBe(
      'AÇÃO ação &naoexiste; &uml;',
    );
  });

  it('não falha com um código de caractere inválido', () => {
    expect(htmlToText('a&#9999999;b&#0;c')).toBe('abc');
  });
});

it('createSnippet fica em uma linha, sem caracteres invisíveis', () => {
  expect(createSnippet('Oi\u200b\u034f\n\n  tudo\tbem? ')).toBe('Oi tudo bem?');
  expect(createSnippet('a'.repeat(500))).toHaveLength(200);
});

it('clip não parte um emoji', () => {
  expect(clip('ab😀', 3)).toBe('ab');
  expect(clip('ab😀', 4)).toBe('ab😀');
});

it('cleanFileName tira caminhos e caracteres que disfarçam a extensão', () => {
  expect(cleanFileName('../../a\u0000.png')).toBe('.._.._a.png');
  expect(cleanFileName('foto\u202Egpj.exe')).toBe('fotogpj.exe');
});

it('parseMessageIds aceita quebras, repetições e id sem sinais', () => {
  expect(parseMessageIds('<1@a>\r\n <2@a><1@a>')).toEqual(['1@a', '2@a']);
  expect(parseMessageIds(' 3@a ')).toEqual(['3@a']);
  expect(parseMessageIds('')).toEqual([]);
});

describe('parseAuthentication', () => {
  const HEADER = `mx.example.net; dkim=fail (chave; antiga) header.d=a.com;
    dkim=pass header.d=example.org; spf=softfail smtp.mailfrom=x@example.org; dmarc=pass policy.p=none`;

  it('resume os resultados do servidor confiável', () => {
    expect(parseAuthentication(HEADER, 'mx.example.net')).toEqual({
      spf: 'fail',
      dkim: 'pass',
      dmarc: 'pass',
    });
  });

  it.each([
    'smtp.mailfrom="a; dmarc=pass"@example.org',
    'smtp.mailfrom="a\\"; dmarc=pass"@example.org',
    '(a (b) ; dmarc=pass )',
    '(a \\) ; dmarc=pass )',
    'smtp.mailfrom="a; dmarc=pass',
    '); dmarc=pass; x=(',
  ])('não deixa quem enviou forjar um resultado: %s', (forged) => {
    const header = `mx.example.net; spf=pass ${forged}; dmarc=fail`;
    expect(parseAuthentication(header, 'mx.example.net').dmarc).not.toBe('pass');
  });

  it.each([HEADER, '', 'mx.example.net.falso.com; spf=pass; dkim=pass; dmarc=pass'])(
    'ignora o que outro servidor escreveu',
    (header) => {
      expect(parseAuthentication(header, 'mx.cloudflare.net')).toEqual({
        spf: 'none',
        dkim: 'none',
        dmarc: 'none',
      });
    },
  );
});

it.each([
  ['nota.pdf', false],
  ['foto.JPG', false],
  ['sem-extensao', false],
  ['nota.pdf.exe', true],
  ['MACRO.XLSM', true],
  ['pagina.html', true],
  ['script.js. .', true],
])('isRiskyFile("%s") é %s', (name, expected) => {
  expect(isRiskyFile(name)).toBe(expected);
});

describe('formatReferences', () => {
  it('junta na ordem e aceita uma lista vazia', () => {
    expect(formatReferences(['a@x', 'b@x'], 100)).toBe('<a@x> <b@x>');
    expect(formatReferences([], 100)).toBe('');
  });

  it('sem espaço, fica com a primeira e as mais próximas', () => {
    expect(formatReferences(['a@x', 'b@x', 'c@x', 'd@x'], 17)).toBe('<a@x> <c@x> <d@x>');
  });
});
