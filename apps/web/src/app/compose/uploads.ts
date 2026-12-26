import { computed, inject, Injectable, signal } from '@angular/core';
import type { DraftAttachment, DraftAttachmentId, DraftId } from '@andoriko/contracts';

import { DraftApi, type NewAttachment } from './draft-api';

export interface Upload extends NewAttachment {
  draftId: DraftId;
  /** De 0 a 1. */
  progress: number;
  hasFailed: boolean;
}

/**
 * Arquivos subindo, um por vez. Seguem mesmo que a pessoa feche a mensagem. Um que falhou fica na
 * lista até ela tentar de novo ou remover.
 */
@Injectable({ providedIn: 'root' })
export class Uploads {
  private readonly api = inject(DraftApi);
  private readonly state = signal<readonly Upload[]>([]);
  private readonly running = new Map<DraftAttachmentId, AbortController>();
  private queue: Promise<unknown> = Promise.resolve();

  readonly all = this.state.asReadonly();
  readonly isActive = computed(() => this.state().some(({ hasFailed }) => !hasFailed));

  of(draftId: DraftId): Upload[] {
    return this.state().filter((upload) => upload.draftId === draftId);
  }

  has(id: DraftAttachmentId): boolean {
    return this.state().some((upload) => upload.id === id);
  }

  /**
   * `prepare` garante que o rascunho existe no servidor. Devolve `undefined` se o arquivo não subiu,
   * por falha ou porque foi removido.
   */
  send(
    draftId: DraftId,
    file: NewAttachment,
    prepare: () => Promise<boolean>,
  ): Promise<DraftAttachment | undefined> {
    const upload: Upload = { ...file, draftId, progress: 0, hasFailed: false };
    this.state.update((uploads) =>
      this.has(file.id)
        ? uploads.map((item) => (item.id === file.id ? upload : item))
        : [...uploads, upload],
    );
    const result = this.queue.then(() => this.run(upload, prepare));
    this.queue = result;
    return result;
  }

  /** Para de enviar e esquece. O que já tiver chegado ao servidor é apagado. */
  cancel(id: DraftAttachmentId): void {
    const upload = this.state().find((item) => item.id === id);
    if (upload === undefined) return;
    this.forget(id);
    this.running.get(id)?.abort();
    if (upload.hasFailed) this.clean(upload);
  }

  forget(id: DraftAttachmentId): void {
    this.state.update((uploads) => uploads.filter((upload) => upload.id !== id));
  }

  /** Espera a fila acabar. */
  async settle(): Promise<void> {
    await this.queue;
  }

  /** Os que falharam passam para outro rascunho, onde a pessoa pode tentar de novo. */
  move(from: DraftId, to: DraftId): void {
    this.state.update((uploads) =>
      uploads.map((upload) => (upload.draftId === from ? { ...upload, draftId: to } : upload)),
    );
  }

  private async run(
    upload: Upload,
    prepare: () => Promise<boolean>,
  ): Promise<DraftAttachment | undefined> {
    const { id, draftId } = upload;
    if (!this.has(id)) return undefined;
    const controller = new AbortController();
    this.running.set(id, controller);
    try {
      if (!(await prepare())) throw new Error('O rascunho não foi salvo');
      const attachment = await this.api.attach(draftId, upload, {
        signal: controller.signal,
        onProgress: (progress) => {
          this.change(id, { progress });
        },
      });
      if (this.has(id)) {
        this.forget(id);
        return attachment;
      }
    } catch {
      this.change(id, { hasFailed: true });
    } finally {
      this.running.delete(id);
    }
    if (!this.has(id)) this.clean(upload);
    return undefined;
  }

  private change(id: DraftAttachmentId, change: Partial<Upload>): void {
    this.state.update((uploads) =>
      uploads.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
    );
  }

  /** Uma resposta perdida pode ter deixado o anexo guardado, e ele sairia sem a pessoa ver. */
  private clean({ draftId, id }: Upload): void {
    this.api.detach(draftId, id).catch(() => undefined);
  }
}
