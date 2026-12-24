import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { CommandPaletteService, OverlayService, type ShyCommand } from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';

const STORAGE_KEY = 'andoriko-shortcuts';
const PALETTE_KEY = '?';

export interface Command extends ShyCommand {
  /** Tecla sozinha, como em `KeyboardEvent.key`. */
  key?: string;
  run: () => void;
}

/** O que dá para fazer agora, pela paleta (Ctrl+K) ou por uma tecla. Cada tela registra o seu. */
@Injectable({ providedIn: 'root' })
export class Commands {
  private readonly document = inject(DOCUMENT);
  private readonly messages = inject(I18n).messages;
  private readonly overlay = inject(OverlayService);
  private readonly palette = inject(CommandPaletteService);
  private readonly sources = new Set<() => readonly Command[]>();
  private readonly keysState = signal(localStorage.getItem(STORAGE_KEY) !== 'off');

  /** Quem usa a voz ou esbarra no teclado precisa poder desligar (WCAG 2.1.4). */
  readonly hasKeys = this.keysState.asReadonly();

  /** Vale enquanto quem chamou existir. O que foi registrado por último vem antes. */
  register(source: () => readonly Command[]): void {
    this.sources.add(source);
    inject(DestroyRef).onDestroy(() => this.sources.delete(source));
  }

  /** Liga os atalhos enquanto o app existir. */
  listen(): void {
    const stop = this.palette.listen(() => this.options());
    this.document.addEventListener('keydown', this.onKeydown);
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.document.removeEventListener('keydown', this.onKeydown);
    });
  }

  open(): void {
    void this.palette.open(this.options());
  }

  setKeys(isOn: boolean): void {
    this.keysState.set(isOn);
    localStorage.setItem(STORAGE_KEY, isOn ? 'on' : 'off');
  }

  private all(): Command[] {
    return [...this.sources].reverse().flatMap((source) => source());
  }

  private options() {
    const { commands } = this.messages();
    const hasKeys = this.hasKeys();
    return {
      label: commands.title,
      placeholder: commands.placeholder,
      emptyText: commands.empty,
      commands: this.all().map(({ key, ...command }) => ({
        ...command,
        ...(hasKeys && key !== undefined && { shortcut: [key === 'Escape' ? 'Esc' : key] }),
      })),
    };
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (!this.hasKeys() || event.defaultPrevented || event.isComposing || event.repeat) return;
    if (event.ctrlKey || event.metaKey || event.altKey || this.overlay.modalOpen()) return;
    const target = event.target instanceof Element ? event.target : undefined;
    // Quem está escrevendo ou em um menu usa as mesmas teclas para outra coisa.
    if (target?.closest('input, textarea, select, [contenteditable], [role="menu"]')) return;
    if (event.key === 'Escape' && this.document.querySelector('[role="menu"]')) return;
    const command = this.all().find(({ key, disabled }) => key === event.key && !disabled);
    if (command === undefined && event.key !== PALETTE_KEY) return;
    event.preventDefault();
    if (command === undefined) this.open();
    else command.run();
  };
}
