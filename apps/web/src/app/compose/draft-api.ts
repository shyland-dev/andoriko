import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  correspondentListSchema,
  type Correspondent,
  CLIENT_HEADER,
  draftAttachmentListSchema,
  draftAttachmentSchema,
  draftListSchema,
  draftSaveResultSchema,
  draftSchema,
  draftSendResultSchema,
  FILE_NAME_HEADER,
  type Draft,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftId,
  type DraftList,
  type DraftSaveRequest,
  type DraftSendRequest,
  type MessageId,
} from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

import { Live } from '../live/live';
import { uploadFile, type UploadOptions } from './upload-file';

/** O navegador só deixa terminar depois de fechar a aba um pedido pequeno. */
const MAX_KEPT_ALIVE = 20_000;

/** Um tipo com caractere fora do comum faria o navegador recusar o cabeçalho. */
const MEDIA_TYPE = /^[\x21-\x7e]+$/;

export interface NewAttachment {
  id: DraftAttachmentId;
  file: File;
  isInline: boolean;
  /** Grande demais para a mensagem: vai como link. */
  isShared: boolean;
}

export const attachmentUrl = (draftId: DraftId, id: DraftAttachmentId) =>
  `/api/drafts/${draftId}/attachments/${id}`;

@Injectable({ providedIn: 'root' })
export class DraftApi {
  private readonly http = inject(HttpClient);
  private readonly headers = { [CLIENT_HEADER]: inject(Live).client };

  async list(): Promise<DraftList['drafts']> {
    const body = await firstValueFrom(this.http.get<unknown>('/api/drafts'));
    return draftListSchema.parse(body).drafts;
  }

  async correspondents(): Promise<Correspondent[]> {
    const body = await firstValueFrom(this.http.get<unknown>('/api/correspondents'));
    return correspondentListSchema.parse(body).correspondents;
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

  /** O rascunho já precisa estar salvo. Repetir com o mesmo id não duplica. */
  async attach(
    draftId: DraftId,
    { id, file, isInline, isShared }: NewAttachment,
    options: Omit<UploadOptions, 'headers'>,
  ): Promise<DraftAttachment> {
    const url = isShared
      ? `/api/drafts/${draftId}/shared-files/${id}`
      : `${attachmentUrl(draftId, id)}${isInline ? '?inline=true' : ''}`;
    const headers = {
      'Content-Type': MEDIA_TYPE.test(file.type) ? file.type : 'application/octet-stream',
      [FILE_NAME_HEADER]: encodeURIComponent(file.name.toWellFormed()),
    };
    return draftAttachmentSchema.parse(await uploadFile(url, file, { ...options, headers }));
  }

  async detach(draftId: DraftId, id: DraftAttachmentId): Promise<void> {
    await firstValueFrom(this.http.delete(attachmentUrl(draftId, id)));
  }

  /** Leva os anexos para um rascunho separado de outro. */
  async copyAttachments(from: DraftId, to: DraftId): Promise<DraftAttachment[]> {
    const response = this.http.post<unknown>(`/api/drafts/${to}/attachments`, { from });
    return draftAttachmentListSchema.parse(await firstValueFrom(response)).attachments;
  }

  async send(id: DraftId, request: DraftSendRequest): Promise<MessageId> {
    const response = this.http.post<unknown>(`/api/drafts/${id}/send`, request);
    return draftSendResultSchema.parse(await firstValueFrom(response)).messageId;
  }

  /** Só responde bem se a mensagem não saiu nem vai sair. */
  async undoSend(id: MessageId): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/outbox/${id}`));
  }

  /** O que estava agendado, falhou ou ficou em dúvida. */
  async sendNow(id: MessageId): Promise<void> {
    await firstValueFrom(this.http.post(`/api/outbox/${id}/send`, null));
  }
}
