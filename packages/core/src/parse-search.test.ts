import { describe, expect, it } from 'vitest';

import { parseSearch } from './index';

const parse = (text: string, timeZone = 'America/Sao_Paulo') => parseSearch(text, timeZone);
const term = (text: string, rest = {}) => ({ text, isPrefix: false, isExcluded: false, ...rest });

describe('parseSearch', () => {
  it('lê palavra, prefixo, frase e exclusão', () => {
    expect(parse('nota reun* "conta de luz" -spam -"vai já" "bom di"*').terms).toEqual([
      term('nota'),
      term('reun*', { isPrefix: true }),
      term('conta de luz'),
      term('spam', { isExcluded: true }),
      term('vai já', { isExcluded: true }),
      term('bom di', { isPrefix: true }),
    ]);
  });

  it('lê os campos em português e em inglês', () => {
    expect(parse('de:ana TO:"Bia Lima" assunto: nota -arquivo:pdf').terms).toEqual([
      term('ana', { field: 'sender' }),
      term('Bia Lima', { field: 'recipients' }),
      term('nota', { field: 'subject' }),
      term('pdf', { field: 'files', isExcluded: true }),
    ]);
  });

  it('lê os estados, e a exclusão inverte', () => {
    expect(parse('é:nãolida e:estrela -tem:anexo -is:unread')).toEqual({
      terms: [],
      filters: [
        { kind: 'read', value: false },
        { kind: 'starred', value: true },
        { kind: 'attachment', value: false },
        { kind: 'read', value: true },
      ],
    });
  });

  it('usa o dia no fuso de quem busca', () => {
    const time = Date.parse('2026-12-24T03:00:00Z');
    expect(parse('depois:2026-12-24 antes:24/12/2026').filters).toEqual([
      { kind: 'after', time },
      { kind: 'before', time },
    ]);
    expect(parse('-antes:2026-12-24').filters).toEqual([{ kind: 'after', time }]);
    // Dia em que o relógio muda: a meia-noite ainda é do horário antigo.
    expect(parse('after:2026-03-08', 'America/New_York').filters).toEqual([
      { kind: 'after', time: Date.parse('2026-03-08T05:00:00Z') },
    ]);
  });

  it('junta filtros repetidos e fica com a data mais restrita', () => {
    const { filters } = parse(
      'is:read é:lida after:2026-01-02 after:2026-01-01 before:2026-03-01 before:2026-02-01',
      'UTC',
    );
    expect(filters).toEqual([
      { kind: 'read', value: true },
      { kind: 'after', time: Date.UTC(2026, 0, 2) },
      { kind: 'before', time: Date.UTC(2026, 1, 1) },
    ]);
  });

  it('entende as aspas curvas do celular', () => {
    expect(parse('“conta de luz”').terms).toEqual([term('conta de luz')]);
  });

  it('trata como texto o que não reconhece', () => {
    expect(parse('https://example.com antes:ontem depois:31/02/2026')).toEqual({
      terms: [term('https://example.com'), term('antes ontem'), term('depois 31/02/2026')],
      filters: [],
    });
  });

  it.each(['', '   ', '-', '"', '""', '*', '-*', 'de:', 'de: ', '-de:', '🎉', '():^', '\u0000'])(
    'ignora %j',
    (text) => {
      expect(parse(text)).toEqual({ terms: [], filters: [] });
    },
  );
});
