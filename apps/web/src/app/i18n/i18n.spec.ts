import { TestBed } from '@angular/core/testing';

import { I18n } from './i18n';

async function createWith(language: string): Promise<I18n> {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  const i18n = TestBed.inject(I18n);
  await i18n.start();
  return i18n;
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
  ])('com o navegador em %s, começa em %s', async (language, expected) => {
    expect((await createWith(language)).locale()).toBe(expected);
  });

  it('prefere a escolha salva ao idioma do navegador', async () => {
    localStorage.setItem('andoriko-locale', 'en');
    expect((await createWith('pt-BR')).messages().inbox.title).toBe('Inbox');
  });

  it('ignora valor salvo desconhecido', async () => {
    localStorage.setItem('andoriko-locale', 'toString');
    expect((await createWith('pt-BR')).locale()).toBe('pt-BR');
  });

  it('troca os textos, o lang da página e guarda a escolha', async () => {
    const i18n = await createWith('pt-BR');
    await i18n.setLocale('en');
    TestBed.tick();
    expect(i18n.messages().appearance.theme).toBe('Theme');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('andoriko-locale')).toBe('en');
  });

  it('fica com a última escolha, mesmo que a anterior termine de baixar depois', async () => {
    const i18n = await createWith('pt-BR');
    const english = i18n.setLocale('en');
    await i18n.setLocale('pt-BR');
    await english;
    expect(i18n.locale()).toBe('pt-BR');
    expect(i18n.messages().inbox.title).toBe('Caixa de entrada');
  });
});
