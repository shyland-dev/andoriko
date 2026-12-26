import { TestBed } from '@angular/core/testing';

import { Correspondents } from './correspondents';
import { DraftApi } from './draft-api';

const PEOPLE = [
  { name: 'João Dias', address: 'joao@example.org' },
  { name: '', address: 'bia@example.org' },
];

function setUp(answer: () => Promise<typeof PEOPLE>) {
  const correspondents = vi.fn(answer);
  TestBed.configureTestingModule({
    providers: [{ provide: DraftApi, useValue: { correspondents } }],
  });
  return { correspondents, service: TestBed.inject(Correspondents) };
}

describe('Correspondents', () => {
  it('acha pelo nome sem acento e pelo endereço, menos quem já está na mensagem', async () => {
    const { service } = setUp(() => Promise.resolve(PEOPLE));
    await service.refresh();
    expect(service.suggest(' JOAO d', new Set())).toEqual([
      { value: 'joao@example.org', label: 'João Dias', description: 'joao@example.org' },
    ]);
    expect(service.suggest('bia@', new Set())).toEqual([{ value: 'bia@example.org' }]);
    expect(service.suggest('bia', new Set(['bia@example.org']))).toEqual([]);
  });

  it('mostra poucas de cada vez', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      name: '',
      address: `p${index.toString()}@example.org`,
    }));
    const { service } = setUp(() => Promise.resolve(many));
    await service.refresh();
    expect(service.suggest('example', new Set())).toHaveLength(8);
  });

  it('lê uma vez a cada poucos minutos, e tenta de novo depois de uma falha', async () => {
    const { service, correspondents } = setUp(() => Promise.reject(new Error('sem rede')));
    await service.refresh();
    expect(service.suggest('', new Set())).toEqual([]);
    correspondents.mockResolvedValue(PEOPLE);
    await service.refresh();
    await service.refresh();
    expect(correspondents).toHaveBeenCalledTimes(2);
  });
});
