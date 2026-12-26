import { parseChips } from './recipients';

describe('parseChips', () => {
  it.each([
    ['ana@example.com', [{ value: 'ana@example.com' }]],
    ['Ana Silva <ana@example.com>', [{ value: 'ana@example.com', label: 'Ana Silva' }]],
    [
      '"Silva, Ana" <ana@example.com>; bia@example.com\n',
      [{ value: 'ana@example.com', label: 'Silva, Ana' }, { value: 'bia@example.com' }],
    ],
    [
      'ana@example.com bia@example.com',
      [{ value: 'ana@example.com' }, { value: 'bia@example.com' }],
    ],
    ['ana@', [{ value: 'ana@', error: 'inválido' }]],
    ['Ana <ana>', [{ value: 'ana', label: 'Ana', error: 'inválido' }]],
    [' , ', []],
  ])('lê %j', (text, chips) => {
    expect(parseChips(text, 'inválido')).toEqual(chips);
  });
});
