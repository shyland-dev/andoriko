import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';

import { en } from './en';
import { ptBr, type Messages } from './pt-br';

/** Para incluir um idioma: criar o arquivo de textos e acrescentar uma linha aqui. */
const LANGUAGES = {
  'pt-BR': { name: 'Português', messages: ptBr },
  en: { name: 'English', messages: en },
} as const satisfies Record<string, { name: string; messages: Messages }>;

export type Locale = keyof typeof LANGUAGES;

export const LOCALES = Object.entries(LANGUAGES).map(([value, { name }]) => ({ value, name }));

const STORAGE_KEY = 'andoriko-locale';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value);
}

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly localeState = signal<Locale>(this.readInitialLocale());

  readonly locale = this.localeState.asReadonly();
  readonly messages = computed<Messages>(() => LANGUAGES[this.localeState()].messages);

  constructor() {
    effect(() => {
      this.document.documentElement.lang = this.localeState();
    });
  }

  setLocale(locale: Locale): void {
    this.localeState.set(locale);
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Armazenamento bloqueado: a escolha vale só para esta visita.
    }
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
