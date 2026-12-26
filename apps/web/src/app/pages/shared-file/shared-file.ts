import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { sharedFileSchema, type SharedFile } from '@andoriko/contracts';
import { ButtonComponent, EmptyStateComponent, SkeletonComponent } from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { readRequestError } from '../../forms/request-error';
import { I18n } from '../../i18n/i18n';
import { formatSize } from '../../mail/format-size';

/** Página de quem recebeu o link de um arquivo grande. */
@Component({
  selector: 'app-shared-file',
  imports: [ButtonComponent, EmptyStateComponent, SkeletonComponent],
  templateUrl: './shared-file.html',
  styleUrl: './shared-file.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedFilePage {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);

  readonly id = input.required<string>();

  /** Fica depois do `#`, que o navegador não manda ao servidor. */
  protected readonly token = inject(DOCUMENT).location.hash.slice(1);
  protected readonly messages = this.i18n.messages;
  protected readonly state = signal<'loading' | 'invalid' | 'failed' | SharedFile>('loading');
  protected readonly address = computed(() => `/api/shared-files/${encodeURIComponent(this.id())}`);
  protected readonly file = computed(() => {
    const state = this.state();
    if (typeof state === 'string') return undefined;
    const { fileName, size, expiresAt } = state;
    const locale = this.i18n.locale();
    const date = new Date(expiresAt).toLocaleDateString(locale, { dateStyle: 'long' });
    const { sharedFile, compose } = this.messages();
    return {
      name: fileName || compose.files.unnamed,
      details: sharedFile.details(formatSize(size, locale), date),
    };
  });

  constructor() {
    effect(() => {
      this.address();
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const response = this.http.post<unknown>(this.address(), { token: this.token });
      this.state.set(sharedFileSchema.parse(await firstValueFrom(response)));
    } catch (cause) {
      const { code } = readRequestError(cause);
      this.state.set(['not_found', 'invalid_request'].includes(code) ? 'invalid' : 'failed');
    }
  }
}
