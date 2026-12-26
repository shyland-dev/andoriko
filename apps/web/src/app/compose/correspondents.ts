import { inject, Injectable, signal } from '@angular/core';
import type { Correspondent } from '@andoriko/contracts';
import type { ShyChipSuggestion } from '@shyland-dev/ui';

import { DraftApi } from './draft-api';

const REFRESH_AFTER = 5 * 60_000;
const MAX_SUGGESTIONS = 8;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Com quem a pessoa troca mensagens. O filtro é feito aqui, sem mandar o que ela digita. */
@Injectable({ providedIn: 'root' })
export class Correspondents {
  private readonly api = inject(DraftApi);
  private readonly state = signal<readonly Correspondent[]>([]);
  private readAt = -Infinity;

  async refresh(): Promise<void> {
    const now = Date.now();
    if (now - this.readAt < REFRESH_AFTER) return;
    this.readAt = now;
    try {
      this.state.set(await this.api.correspondents());
    } catch {
      // As sugestões são um complemento: dá para digitar o endereço inteiro.
      this.readAt = -Infinity;
    }
  }

  /** `taken` são os endereços que já estão na mensagem, em minúsculas. */
  suggest(text: string, taken: ReadonlySet<string>): ShyChipSuggestion[] {
    const query = fold(text.trim());
    return this.state()
      .filter(
        ({ name, address }) =>
          !taken.has(address.toLowerCase()) && fold(`${name} ${address}`).includes(query),
      )
      .slice(0, MAX_SUGGESTIONS)
      .map(({ name, address }) =>
        name === '' ? { value: address } : { value: address, label: name, description: address },
      );
  }
}
