import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  CLIENT_HEADER,
  mailboxListSchema,
  messageChangeResultSchema,
  messagePageSchema,
  retentionPreviewSchema,
  type Mailbox,
  type MailboxId,
  type MailView,
  type MessageChangeRequest,
  type MessageChangeResult,
  type MessagePage,
  type SpamLevel,
  type WrittenBody,
  type RetentionRequest,
} from '@andoriko/contracts';
import { firstValueFrom, type Observable } from 'rxjs';

import { Live } from '../live/live';

/** O que a lista mostra. */
export interface MailQuery {
  view: MailView;
  /** Sem ela, junta todas as caixas. */
  mailboxId: MailboxId | undefined;
  onlyUnread: boolean;
  /** Vazio fora da busca. */
  searchText: string;
}

@Injectable({ providedIn: 'root' })
export class MailApi {
  private readonly http = inject(HttpClient);
  private readonly live = inject(Live);

  async mailboxes(): Promise<Mailbox[]> {
    const body = await firstValueFrom(this.http.get<unknown>('/api/mailboxes'));
    return mailboxListSchema.parse(body).mailboxes;
  }

  async saveSignature(id: MailboxId, signature: WrittenBody): Promise<void> {
    await firstValueFrom(this.http.put(`/api/mailboxes/${id}/signature`, { signature }));
  }

  /** Quantas mensagens o prazo apagaria logo. */
  async previewRetention(id: MailboxId, request: RetentionRequest): Promise<number> {
    const response = this.http.post<unknown>(`/api/mailboxes/${id}/retention-preview`, request);
    return retentionPreviewSchema.parse(await firstValueFrom(response)).count;
  }

  async saveRetention(id: MailboxId, request: RetentionRequest): Promise<void> {
    await firstValueFrom(this.http.put(`/api/mailboxes/${id}/retention`, request));
  }

  async saveSpamLevel(id: MailboxId, level: SpamLevel): Promise<void> {
    await firstValueFrom(this.http.put(`/api/mailboxes/${id}/spam-level`, { level }));
  }

  async list(query: MailQuery, cursor?: string): Promise<MessagePage> {
    const response =
      query.searchText === '' ? this.read(query, cursor) : this.search(query, cursor);
    return messagePageSchema.parse(await firstValueFrom(response));
  }

  async change(request: MessageChangeRequest): Promise<MessageChangeResult> {
    const response = this.http.post<unknown>('/api/messages/changes', request, {
      headers: { [CLIENT_HEADER]: this.live.client },
    });
    return messageChangeResultSchema.parse(await firstValueFrom(response));
  }

  private read(query: MailQuery, cursor?: string): Observable<unknown> {
    const { view, mailboxId, onlyUnread } = query;
    return this.http.get<unknown>('/api/messages', {
      params: {
        view,
        ...(mailboxId && { mailboxId }),
        ...(onlyUnread && { unread: true }),
        ...(cursor && { cursor }),
      },
    });
  }

  private search(query: MailQuery, cursor?: string): Observable<unknown> {
    const { view, mailboxId, searchText } = query;
    return this.http.post<unknown>('/api/messages/search', {
      text: searchText,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      view,
      ...(mailboxId && { mailboxId }),
      ...(cursor && { cursor }),
    });
  }
}
