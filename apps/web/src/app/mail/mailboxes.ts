import { computed, inject, Injectable, signal } from '@angular/core';
import type { Mailbox, MailboxId } from '@andoriko/contracts';

import { MailApi } from './mail-api';

/** As caixas da pessoa e quantas mensagens não lidas cada uma tem. */
@Injectable({ providedIn: 'root' })
export class Mailboxes {
  private readonly api = inject(MailApi);
  private readonly state = signal<readonly Mailbox[] | undefined>(undefined);
  private lastRead = 0;

  /** `undefined` enquanto não foram lidas. */
  readonly all = this.state.asReadonly();
  /** Todos os endereços da pessoa, em minúsculas. */
  readonly addresses = computed(
    () => new Set((this.state() ?? []).flatMap(({ addresses }) => addresses)),
  );

  async refresh(): Promise<void> {
    const read = (this.lastRead += 1);
    try {
      const mailboxes = await this.api.mailboxes();
      // Uma leitura mais nova já está a caminho: esta pode ter contagens antigas.
      if (read === this.lastRead) this.state.set(mailboxes);
    } catch {
      // As contagens são um complemento: a lista mostra o próprio erro e tenta de novo.
    }
  }

  unread(folder: 'inbox' | 'spam', mailboxId?: MailboxId): number {
    return this.sum(mailboxId, ({ unread }) => unread[folder]);
  }

  /** Enviadas com problema que ninguém abriu ainda. */
  problems(mailboxId?: MailboxId): number {
    return this.sum(mailboxId, ({ problems }) => problems);
  }

  private sum(mailboxId: MailboxId | undefined, count: (mailbox: Mailbox) => number): number {
    return (this.state() ?? [])
      .filter((mailbox) => mailboxId === undefined || mailbox.id === mailboxId)
      .reduce((total, mailbox) => total + count(mailbox), 0);
  }
}
