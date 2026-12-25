import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  domainDiagnosisSchema,
  domainListSchema,
  receivingPlanSchema,
  type DomainDiagnosis,
  type DomainList,
  type ReceivingPlan,
  type ReceivingRequest,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const TOKEN_URL = '/api/cloudflare-token';
const domainUrl = (domain: string) => `/api/domains/${encodeURIComponent(domain)}`;

@Injectable({ providedIn: 'root' })
export class DomainsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<DomainList> {
    return this.http.get<unknown>('/api/domains').pipe(map((body) => domainListSchema.parse(body)));
  }

  diagnose(domain: string): Observable<DomainDiagnosis> {
    return this.http
      .get<unknown>(domainUrl(domain))
      .pipe(map((body) => domainDiagnosisSchema.parse(body)));
  }

  previewReceiving(domain: string, host: string): Observable<ReceivingPlan> {
    return this.http
      .get<unknown>(`${domainUrl(domain)}/receiving`, { params: { host } })
      .pipe(map((body) => receivingPlanSchema.parse(body)));
  }

  async connectReceiving(domain: string, request: ReceivingRequest): Promise<void> {
    await firstValueFrom(this.http.post(`${domainUrl(domain)}/receiving`, request));
  }

  async saveToken(token: string): Promise<void> {
    await firstValueFrom(this.http.put(TOKEN_URL, { token }));
  }

  async removeToken(): Promise<void> {
    await firstValueFrom(this.http.delete(TOKEN_URL));
  }
}
