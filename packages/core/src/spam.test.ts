import { describe, expect, it } from 'vitest';

import { judgeSpam, listWords, weighWords, type SpamSignals } from './spam';

const CLEAN: SpamSignals = {
  spf: 'pass',
  dkim: 'pass',
  dmarc: 'pass',
  from: { name: 'Bia', address: 'bia@example.org' },
  replyTo: [],
  fileNames: ['nota.pdf'],
  isOwnAddress: false,
  lesson: null,
  isKnown: false,
  words: [],
  lessons: [],
};
const NONE = { spf: 'none', dkim: 'none', dmarc: 'none' } as const;
const judge = (
  changes: Partial<SpamSignals>,
  level: 'off' | 'low' | 'normal' | 'high' = 'normal',
) => judgeSpam({ ...CLEAN, ...changes }, level);

describe('judgeSpam', () => {
  it('um motivo fraco sozinho não basta', () => {
    expect(judge({})).toBeUndefined();
    expect(judge(NONE)).toBeUndefined();
    expect(judge({ dmarc: 'fail' })).toBeUndefined();
    expect(judge({ fileNames: ['fatura.exe'] })).toBeUndefined();
    expect(judge({ replyTo: ['x@example.net'] })).toBeUndefined();
  });

  it('motivos somados levam ao spam, do mais forte ao mais fraco', () => {
    expect(judge({ dmarc: 'fail', fileNames: ['fatura.exe'] })).toEqual([
      'failed_check',
      'risky_file',
    ]);
    expect(judge({ ...NONE, isOwnAddress: true })).toEqual(['own_address', 'unverified']);
    const from = { name: 'Banco <aviso@example.com>', address: 'x@example.net' };
    expect(judge({ ...NONE, from, replyTo: ['y@example.org'] })).toEqual([
      'hidden_address',
      'unverified',
      'reply_elsewhere',
    ]);
  });

  it('o nível muda quanto é preciso', () => {
    const signals = { dmarc: 'fail', fileNames: ['fatura.exe'] } as const;
    expect(judge({ dmarc: 'fail' }, 'high')).toEqual(['failed_check']);
    expect(judge(signals, 'low')).toBeUndefined();
    expect(judge({ lesson: 'spam' }, 'low')).toEqual(['sender']);
    expect(judge({ ...signals, lesson: 'spam' }, 'off')).toBeUndefined();
  });

  it('um conhecido verificado nunca vai, e o endereço dele falsificado pode ir', () => {
    const risky = { fileNames: ['a.exe'], replyTo: ['x@example.net'] };
    for (const known of [{ isKnown: true }, { lesson: 'ham' as const }]) {
      expect(judge({ ...known, ...risky }, 'high')).toBeUndefined();
      expect(judge({ ...known, ...risky, isOwnAddress: true, dmarc: 'fail' })).toBeDefined();
    }
    expect(judge({ isKnown: true, lesson: 'spam' })).toEqual(['sender']);
  });

  it('"não é spam" também ajuda quem não tem DMARC', () => {
    expect(judge({ ...NONE, isOwnAddress: true, lesson: 'ham' })).toBeUndefined();
  });

  it('subdomínios do mesmo dono não são outro endereço', () => {
    const from = { name: 'loja@example.org', address: 'x@mail.example.org' };
    expect(judge({ from, replyTo: ['sac@example.org'], dmarc: 'fail' })).toBeUndefined();
  });
});

describe('palavras', () => {
  const spam = { isSpam: true, words: listWords('Prêmio', 'ganhe dinheiro rápido clicando aqui') };
  const kept = { isSpam: false, words: listWords('Reunião', 'segue a pauta do projeto amanhã') };
  const lessons = [...Array<typeof spam>(5).fill(spam), ...Array<typeof kept>(5).fill(kept)];

  it('não guarda o texto, e ignora maiúsculas e repetição', () => {
    const words = listWords('Olá OLÁ', 'mundo de números 123');
    expect(words).toHaveLength(3);
    expect(words.join(' ')).not.toMatch(/mundo|olá/);
    expect(listWords('', 'palavra '.repeat(9_000))).toHaveLength(1);
  });

  it('só valem com exemplos dos dois lados', () => {
    expect(weighWords(spam.words, lessons)).toBe(50);
    expect(weighWords(kept.words, lessons)).toBe(-20);
    expect(weighWords(listWords('', 'nada disso apareceu'), lessons)).toBe(0);
    expect(weighWords(spam.words, lessons.slice(1))).toBe(0);
    expect(
      weighWords(
        spam.words,
        lessons.filter(({ isSpam }) => isSpam),
      ),
    ).toBe(0);
  });

  it('sozinhas não levam ao spam no nível normal', () => {
    expect(judge({ words: spam.words, lessons })).toBeUndefined();
    expect(judge({ ...NONE, words: spam.words, lessons })).toEqual(['words', 'unverified']);
  });
});
