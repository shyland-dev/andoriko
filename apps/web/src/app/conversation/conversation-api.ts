import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  messageBodySchema,
  threadSchema,
  type MessageBody,
  type MessageId,
  type Thread,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error('Imagem ilegível'));
    };
    reader.readAsDataURL(blob);
  });
}

@Injectable({ providedIn: 'root' })
export class ConversationApi {
  private readonly http = inject(HttpClient);

  thread(id: string): Observable<Thread> {
    return this.http
      .get<unknown>(`/api/threads/${encodeURIComponent(id)}`)
      .pipe(map((body) => threadSchema.parse(body)));
  }

  body(id: MessageId): Observable<MessageBody> {
    return this.http
      .get<unknown>(`/api/messages/${id}/body`)
      .pipe(map((body) => messageBodySchema.parse(body)));
  }

  attachmentUrl(id: MessageId, position: number): string {
    return `/api/messages/${id}/attachments/${position.toString()}`;
  }

  originalUrl(id: MessageId): string {
    return `/api/messages/${id}/original`;
  }

  /**
   * As imagens chegam ao iframe já dentro do documento. Ele não tem permissão para buscar nada, nem
   * no Andoriko.
   */
  async attachmentImage(id: MessageId, position: number): Promise<string> {
    return this.readImage(
      this.http.get(this.attachmentUrl(id, position), { responseType: 'blob' }),
    );
  }

  /** O Worker busca a imagem, e quem enviou não vê o IP da pessoa. */
  async remoteImage(id: MessageId, url: string): Promise<string> {
    const path = `/api/messages/${id}/remote-image`;
    return this.readImage(this.http.post(path, { url }, { responseType: 'blob' }));
  }

  async setTrusted(id: MessageId, isTrusted: boolean): Promise<void> {
    const path = `/api/messages/${id}/trusted-sender`;
    await firstValueFrom(isTrusted ? this.http.put(path, null) : this.http.delete(path));
  }

  private async readImage(response: Observable<Blob>): Promise<string> {
    const blob = await firstValueFrom(response);
    if (!blob.type.startsWith('image/')) throw new Error('Não é uma imagem que dê para mostrar');
    return toDataUrl(blob);
  }
}
