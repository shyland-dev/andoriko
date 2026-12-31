import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';

import { ptBr, type Messages } from './pt-br';

/**
 * Para incluir um idioma: criar o arquivo de textos e acrescentar uma linha aqui.
 * Só o português entra na primeira carga; os demais são baixados quando alguém os usa.
 */
const LANGUAGES = {
  'pt-BR': { name: 'Português', messages: ptBr },
  en: { name: 'English', load: async () => (await import('./en')).en },
} as const satisfies Record<string, Language>;

type Language = { name: string } & ({ messages: Messages } | { load: () => Promise<Messages> });

export type Locale = keyof typeof LANGUAGES;

export const LOCALES = Object.entries(LANGUAGES).map(([value, { name }]) => ({ value, name }));

const STORAGE_KEY = 'andoriko-locale';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value);
}

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<{ locale: Locale; messages: Messages }>({
    locale: 'pt-BR',
    messages: ptBr,
  });
  /** O último idioma pedido: um que termine de baixar depois não desfaz a escolha mais nova. */
  private wanted: Locale = 'pt-BR';

  readonly locale = computed(() => this.current().locale);
  readonly messages = computed(() => this.current().messages);

  constructor() {
    effect(() => {
      this.document.documentElement.lang = this.locale();
    });
  }

  /** Antes da primeira tela. Se os textos não baixarem, a tela abre em português. */
  async start(): Promise<void> {
    await this.show(this.readInitialLocale()).catch(() => undefined);
  }

  async setLocale(locale: Locale): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Armazenamento bloqueado: a escolha vale só para esta visita.
    }
    await this.show(locale);
  }

  private async show(locale: Locale): Promise<void> {
    this.wanted = locale;
    const language: Language = LANGUAGES[locale];
    const messages = 'load' in language ? await language.load() : language.messages;
    if (this.wanted === locale) this.current.set({ locale, messages });
  }

  private readInitialLocale(): Locale {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isLocale(saved)) return saved;
    } catch {
      // Armazenamento bloqueado: segue o idioma do navegador.
    }
    return navigator.language.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
  }
}
