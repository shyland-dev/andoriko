import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type RouterStateSnapshot } from '@angular/router';

import { I18n } from './i18n/i18n';
import type { Messages } from './i18n/pt-br';

/** Páginas com título próprio. A rota guarda a chave, e o título acompanha a troca de idioma. */
export type PageKey = {
  [K in keyof Messages]: Messages[K] extends { title: string } ? K : never;
}[keyof Messages];

@Injectable()
export class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18n);
  private readonly page = signal<PageKey | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const page = this.page();
      this.title.setTitle(page ? `${this.i18n.messages()[page].title} · Andoriko` : 'Andoriko');
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    // As rotas só recebem PageKey em `title` (ver app.routes.ts).
    this.page.set(this.buildTitle(snapshot) as PageKey | undefined);
  }
}
