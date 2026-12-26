import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { Attachment, DraftSource, MessageBody } from '@andoriko/contracts';
import { AlertComponent, ButtonComponent, SkeletonComponent } from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { ConversationApi } from '../conversation/conversation-api';
import { MessageFrame } from '../conversation/message-frame';
import { loadImages } from '../conversation/message-images';
import { I18n } from '../i18n/i18n';
import { cleanMessage } from '../mail/message-html';

/** Mostra o que o servidor vai citar. */
@Component({
  selector: 'app-quoted-message',
  imports: [AlertComponent, ButtonComponent, MessageFrame, SkeletonComponent],
  templateUrl: './quoted-message.html',
  styleUrl: './quoted-message.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuotedMessage {
  private readonly api = inject(ConversationApi);
  private readonly closing = new AbortController();

  readonly source = input.required<DraftSource>();
  readonly attachments = input.required<readonly Attachment[]>();

  protected readonly messages = inject(I18n).messages;
  protected readonly state = signal<'loading' | 'failed' | MessageBody>('loading');
  protected readonly images = signal<ReadonlyMap<number, string>>(new Map());
  protected readonly text = computed(() => {
    const state = this.state();
    return typeof state === 'string' ? '' : state.text;
  });
  protected readonly html = computed(() => {
    const state = this.state();
    if (typeof state === 'string' || state.html === null) return undefined;
    const clean = cleanMessage(state.html);
    return clean.isEmpty ? undefined : clean;
  });
  protected readonly hasRemoteImages = computed(
    () => this.html()?.images.some(({ kind }) => kind === 'remote') ?? false,
  );

  constructor() {
    const messageId = computed(() => this.source().messageId);
    effect(() => {
      messageId();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      this.closing.abort();
    });
  }

  protected async load(): Promise<void> {
    const { messageId } = this.source();
    this.state.set('loading');
    try {
      this.state.set(await firstValueFrom(this.api.body(messageId)));
    } catch {
      this.state.set('failed');
      return;
    }
    await loadImages(
      this.html()?.images ?? [],
      'attachment',
      async (source) => {
        const file = this.attachments().find(
          ({ contentId }) => source.kind === 'attachment' && contentId === source.contentId,
        );
        if (file === undefined) throw new Error('A imagem não veio na mensagem');
        return this.api.attachmentImage(messageId, file.position);
      },
      (positions, url) => {
        this.images.update(
          (images) =>
            new Map([...images, ...positions.map((position) => [position, url] as const)]),
        );
      },
      this.closing.signal,
    );
  }
}
