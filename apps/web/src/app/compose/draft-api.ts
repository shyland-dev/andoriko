import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  CLIENT_HEADER,
  draftListSchema,
  draftSaveResultSchema,
  draftSchema,
  draftSendResultSchema,
  type Draft,
  type DraftId,
  type DraftList,
  type DraftSaveRequest,
  type MessageId,
} from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

import { Live } from '../live/live';

/** O navegador só deixa terminar depois de fechar a aba um pedido pequeno. */
const MAX_KEPT_ALIVE = 20_000;

@Injectable({ providedIn: 'root' })
export class DraftApi {
  private readonly http = inject(HttpClient);
  private readonly headers = { [CLIENT_HEADER]: inject(Live).client };

  async list(): Promise<DraftList['drafts']> {
    const body = await firstValueFrom(this.http.get<unknown>('/api/drafts'));
    return draftListSchema.parse(body).drafts;
  }

  async read(id: DraftId): Promise<Draft> {
    return draftSchema.parse(await firstValueFrom(this.http.get<unknown>(`/api/drafts/${id}`)));
  }

  /** Devolve a revisão gravada. */
  async save(id: DraftId, request: DraftSaveRequest): Promise<number> {
    const response = this.http.put<unknown>(`/api/drafts/${id}`, request, {
      headers: this.headers,
      keepalive: JSON.stringify(request).length <= MAX_KEPT_ALIVE,
    });
    return draftSaveResultSchema.parse(await firstValueFrom(response)).revision;
  }

  async remove(id: DraftId): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/drafts/${id}`, { headers: this.headers }));
  }

  async send(id: DraftId, revision: number): Promise<MessageId> {
    const response = this.http.post<unknown>(`/api/drafts/${id}/send`, { revision });
    return draftSendResultSchema.parse(await firstValueFrom(response)).messageId;
  }

  /** Só responde bem se a mensagem não saiu nem vai sair. */
  async undoSend(id: MessageId): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/outbox/${id}`));
  }
}
