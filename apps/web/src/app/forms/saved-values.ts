import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AlertComponent, ButtonComponent, CardComponent, IconComponent } from '@shyland-dev/ui';

import { I18n } from '../i18n/i18n';

/** Mostra códigos que só aparecem uma vez, com copiar e baixar. */
@Component({
  selector: 'app-saved-values',
  imports: [AlertComponent, ButtonComponent, CardComponent, IconComponent],
  templateUrl: './saved-values.html',
  styleUrl: './saved-values.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedValues {
  private readonly document = inject(DOCUMENT);

  readonly heading = input.required<string>();
  readonly description = input.required<string>();
  readonly values = input.required<string[]>();
  readonly fileName = input.required<string>();
  readonly done = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly copyState = signal<'idle' | 'copied' | 'failed'>('idle');
  /** Grupos de 4 são mais fáceis de copiar à mão. A API ignora os hífens. */
  protected readonly grouped = computed(() =>
    this.values().map((value) => value.replace(/.{4}(?=.)/g, '$&-')),
  );

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.grouped().join('\n'));
      this.copyState.set('copied');
    } catch {
      this.copyState.set('failed');
    }
  }

  protected download(): void {
    const text = [this.heading(), ...this.grouped(), ''].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = this.fileName();
    link.click();
    URL.revokeObjectURL(url);
  }
}
