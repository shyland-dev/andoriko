import { suggestMoments } from './suggest-moments';

const describeAll = (now: Date) =>
  suggestMoments(now).map(({ kind, date }) => [kind, date.getDate(), date.getHours()]);

describe('suggestMoments', () => {
  it('oferece amanhã e a próxima segunda, às 8h', () => {
    // Quarta, 7 de janeiro de 2026.
    expect(describeAll(new Date(2026, 0, 7, 23, 30))).toEqual([
      ['tomorrow', 8, 8],
      ['monday', 12, 8],
    ]);
  });

  it('na segunda, a próxima é a da outra semana', () => {
    expect(describeAll(new Date(2026, 0, 5, 7))).toEqual([
      ['tomorrow', 6, 8],
      ['monday', 12, 8],
    ]);
  });

  it('no domingo, não repete o mesmo dia', () => {
    expect(describeAll(new Date(2026, 0, 4, 12))).toEqual([['tomorrow', 5, 8]]);
  });
});
