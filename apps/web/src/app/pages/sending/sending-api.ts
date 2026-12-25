import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  sendingDomainListSchema,
  type SendingDomain,
  type SendProviderRequest,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SendingApi {
  private readonly http = inject(HttpClient);

  domains(): Observable<SendingDomain[]> {
    return this.http
      .get<unknown>('/api/sending-domains')
      .pipe(map((body) => sendingDomainListSchema.parse(body).domains));
  }

  async save(domain: string, provider: SendProviderRequest): Promise<void> {
    await firstValueFrom(
      this.http.put(`/api/sending-domains/${encodeURIComponent(domain)}`, provider),
    );
  }
}
