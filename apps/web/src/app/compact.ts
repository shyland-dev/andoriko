import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Tela em pé: uma coluna por vez. É o mesmo critério do menu da lib. */
@Injectable({ providedIn: 'root' })
export class Compact {
  private readonly state = signal(false);

  readonly isCompact = this.state.asReadonly();

  constructor() {
    const { defaultView } = inject(DOCUMENT);
    // O jsdom não tem matchMedia.
    if (typeof defaultView?.matchMedia !== 'function') return;
    const query = defaultView.matchMedia('(orientation: portrait)');
    const read = () => {
      this.state.set(query.matches);
    };
    read();
    query.addEventListener('change', read);
    inject(DestroyRef).onDestroy(() => {
      query.removeEventListener('change', read);
    });
  }
}
