import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
  importResultSchema,
  type ImportFolder,
  type ImportResult,
  type MailboxId,
} from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

import { readRequestError } from '../forms/request-error';
import { Mailboxes } from '../mail/mailboxes';
import { CompressedFileError, readMessages, type FileMessage } from './read-messages';

/** Mensagens a caminho ao mesmo tempo, e quanto elas podem somar: o servidor lê cada uma inteira. */
const MAX_PARALLEL = 4;
const MAX_IN_FLIGHT = 8 * 1024 * 1024;
const MAX_TRIES = 6;
const CHECKPOINT_PREFIX = 'andoriko-import';

/** Espera antes de tentar de novo. */
export const RETRY_WAIT = new InjectionToken<(attempt: number) => Promise<void>>('RETRY_WAIT', {
  factory: () => (attempt) => new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt)),
});

export type ImportProblem = 'too_large' | 'unreadable';
export type ImportStop = 'cancelled' | 'connection' | 'compressed' | 'access' | 'file';

export interface ImportProgress {
  status: 'running' | 'done' | 'stopped';
  /** Por que parou. */
  reason?: ImportStop;
  mailbox: string;
  /** Em bytes. */
  read: number;
  total: number;
  counts: Record<ImportResult['outcome'] | 'skipped', number>;
  /** As que não entraram, pela posição no arquivo. */
  problems: { file: string; position: number; problem: ImportProblem }[];
}

export interface ImportRequest {
  mailbox: { id: MailboxId; name: string };
  files: readonly File[];
  folder: ImportFolder;
}

class StopImport extends Error {
  readonly reason: ImportStop;
  constructor(reason: ImportStop) {
    super(reason);
    this.reason = reason;
  }
}

const toError = (cause: unknown) =>
  cause instanceof Error ? cause : new Error('Falha desconhecida', { cause });

/** Envia as mensagens de um arquivo, uma por vez. Continua enquanto a pessoa usa outras telas. */
@Injectable({ providedIn: 'root' })
export class MailImport {
  private readonly http = inject(HttpClient);
  private readonly mailboxes = inject(Mailboxes);
  private readonly wait = inject(RETRY_WAIT);
  private readonly state = signal<ImportProgress | undefined>(undefined);
  private isCancelled = false;

  readonly progress = this.state.asReadonly();

  constructor() {
    const { defaultView } = inject(DOCUMENT);
    const warn = (event: BeforeUnloadEvent) => {
      if (this.state()?.status === 'running') event.preventDefault();
    };
    defaultView?.addEventListener('beforeunload', warn);
    inject(DestroyRef).onDestroy(() => {
      defaultView?.removeEventListener('beforeunload', warn);
    });
  }

  /** Pede para começar. A recusa sobe para a tela; daí em diante, tudo fica em `progress`. */
  async start(request: ImportRequest): Promise<void> {
    if (this.state()?.status === 'running') return;
    await firstValueFrom(this.http.post(`/api/mailboxes/${request.mailbox.id}/imports`, null));
    this.isCancelled = false;
    this.state.set({
      status: 'running',
      mailbox: request.mailbox.name,
      read: 0,
      total: request.files.reduce((total, { size }) => total + size, 0),
      counts: { imported: 0, duplicate: 0, draft: 0, skipped: 0 },
      problems: [],
    });
    void this.run(request);
  }

  /** O que já está a caminho termina. */
  cancel(): void {
    this.isCancelled = true;
  }

  private update(change: (progress: ImportProgress) => Partial<ImportProgress>): void {
    this.state.update((progress) => progress && { ...progress, ...change(progress) });
  }

  private async run({ files, ...request }: ImportRequest): Promise<void> {
    try {
      let before = 0;
      for (const file of files) {
        await this.importFile(file, before, request);
        before += file.size;
      }
      this.update(({ total }) => ({ status: 'done', read: total }));
    } catch (error) {
      const reason = error instanceof StopImport ? error.reason : 'file';
      this.update(() => ({ status: 'stopped', reason }));
    }
    void this.mailboxes.refresh();
  }

  private async importFile(
    file: File,
    before: number,
    { mailbox, folder }: Omit<ImportRequest, 'files'>,
  ): Promise<void> {
    // Sem o nome do arquivo, que diria a quem usa o aparelho o que foi importado.
    const key = [CHECKPOINT_PREFIX, mailbox.id, file.size, file.lastModified].join(':');
    const resumeAt = Number(localStorage.getItem(key) ?? 0);
    const url = `/api/mailboxes/${mailbox.id}/messages?folder=${folder}`;
    const inFlight = new Map<number, { size: number; sending: Promise<void> }>();
    let failure: Error | undefined;
    let position = 0;
    /** A próxima a enviar. A que já foi lida mas ainda espera a vez não conta. */
    let next = resumeAt;

    const send = async (index: number, { bytes }: FileMessage) => {
      try {
        const outcome = bytes === undefined ? 'too_large' : await this.send(url, bytes);
        if (outcome === 'too_large' || outcome === 'unreadable') {
          const problem = { file: file.name, position: index + 1, problem: outcome };
          this.update(({ problems }) => ({ problems: [...problems, problem] }));
        } else {
          this.update(({ counts }) => ({
            counts: { ...counts, [outcome]: counts[outcome] + 1 },
          }));
        }
        inFlight.delete(index);
        // Tudo antes da mais antiga a caminho já terminou.
        if (failure === undefined) {
          localStorage.setItem(key, Math.min(next, ...inFlight.keys()).toString());
        }
      } catch (error) {
        failure ??= toError(error);
      }
    };
    const drain = () => Promise.all([...inFlight.values()].map(({ sending }) => sending));
    const sizeInFlight = () => [...inFlight.values()].reduce((total, { size }) => total + size, 0);

    try {
      for await (const message of readMessages(file)) {
        const index = position;
        position += 1;
        if (index < resumeAt) {
          this.update(({ counts }) => ({ counts: { ...counts, skipped: counts.skipped + 1 } }));
          continue;
        }
        const size = message.bytes?.length ?? 0;
        while (
          failure === undefined &&
          inFlight.size > 0 &&
          (inFlight.size >= MAX_PARALLEL || sizeInFlight() + size > MAX_IN_FLIGHT)
        ) {
          await Promise.race([...inFlight.values()].map(({ sending }) => sending));
        }
        if (failure !== undefined) break;
        if (this.isCancelled) throw new StopImport('cancelled');
        const slot = { size, sending: Promise.resolve() };
        inFlight.set(index, slot);
        next = position;
        slot.sending = send(index, message);
        this.update(() => ({ read: before + message.end }));
      }
    } catch (error) {
      failure ??=
        error instanceof CompressedFileError ? new StopImport('compressed') : toError(error);
    }
    await drain();
    if (failure !== undefined) throw failure;
    localStorage.removeItem(key);
  }

  /** Repete o que falhou por rede ou no servidor: a mesma mensagem não entra duas vezes. */
  private async send(
    url: string,
    bytes: Uint8Array<ArrayBuffer>,
  ): Promise<ImportResult['outcome'] | ImportProblem> {
    const body = new Blob([bytes], { type: 'message/rfc822' });
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await firstValueFrom(this.http.post<unknown>(url, body));
        return importResultSchema.parse(response).outcome;
      } catch (error) {
        const { code } = readRequestError(error);
        if (code === 'request_too_large') return 'too_large';
        if (code === 'message_unreadable') return 'unreadable';
        const status = error instanceof HttpErrorResponse ? error.status : 500;
        if (status >= 400 && status < 500 && status !== 429) throw new StopImport('access');
        if (attempt === MAX_TRIES || this.isCancelled) throw new StopImport('connection');
        await this.wait(attempt);
      }
    }
  }
}
