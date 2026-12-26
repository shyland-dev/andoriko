import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Se o aparelho tem rede. O servidor ainda pode não responder. */
@Injectable({ providedIn: 'root' })
export class Connection {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly state = signal(this.view?.navigator.onLine ?? true);

  readonly isOnline = this.state.asReadonly();

  constructor() {
    const update = () => {
      this.state.set(this.view?.navigator.onLine ?? true);
    };
    this.view?.addEventListener('online', update);
    this.view?.addEventListener('offline', update);
    inject(DestroyRef).onDestroy(() => {
      this.view?.removeEventListener('online', update);
      this.view?.removeEventListener('offline', update);
    });
  }
}
