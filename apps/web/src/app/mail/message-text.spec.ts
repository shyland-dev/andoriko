import { splitLinks, splitQuote } from './message-text';

describe('splitLinks', () => {
  it('separa o link da pontuação', () => {
    expect(splitLinks('Veja https://example.com/a?b=1. Até!')).toEqual([
      { text: 'Veja ' },
      { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
      { text: '. Até!' },
    ]);
  });

  it('não cria link com outro protocolo', () => {
    expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  });
});

describe('splitQuote', () => {
  it('separa a citação e quem a apresenta', () => {
    const text =
      'Combinado!\n\nEm qui., 24 de dez. de 2026, Ana\n<ana@example.com> escreveu:\n> Oi\n>\n> Tudo bem?\n';
    expect(splitQuote(text)).toEqual({
      own: 'Combinado!',
      quote:
        'Em qui., 24 de dez. de 2026, Ana\n<ana@example.com> escreveu:\n> Oi\n>\n> Tudo bem?\n',
    });
  });

  it.each(['Sem citação', '> só citação', 'a\n> resposta no meio\nb', ''])('mantém %j', (text) => {
    expect(splitQuote(text)).toEqual({ own: text, quote: '' });
  });
});
