import { TestBed } from '@angular/core/testing';

import { I18n } from './i18n';

function createWith(language: string): I18n {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  return TestBed.inject(I18n);
}

describe('I18n', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['pt-PT', 'pt-BR'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
  ])('com o navegador em %s, começa em %s', (language, expected) => {
    expect(createWith(language).locale()).toBe(expected);
  });

  it('prefere a escolha salva ao idioma do navegador', () => {
    localStorage.setItem('andoriko-locale', 'en');
    expect(createWith('pt-BR').messages().inbox.title).toBe('Inbox');
  });

  it('ignora valor salvo desconhecido', () => {
    localStorage.setItem('andoriko-locale', 'toString');
    expect(createWith('pt-BR').locale()).toBe('pt-BR');
  });

  it('troca os textos, o lang da página e guarda a escolha', () => {
    const i18n = createWith('pt-BR');
    i18n.setLocale('en');
    TestBed.tick();
    expect(i18n.messages().appearance.theme).toBe('Theme');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('andoriko-locale')).toBe('en');
  });
});
