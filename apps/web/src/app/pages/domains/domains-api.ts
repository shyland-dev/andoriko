import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  domainDiagnosisSchema,
  domainListSchema,
  type DomainDiagnosis,
  type DomainList,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const TOKEN_URL = '/api/cloudflare-token';

@Injectable({ providedIn: 'root' })
export class DomainsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<DomainList> {
    return this.http.get<unknown>('/api/domains').pipe(map((body) => domainListSchema.parse(body)));
  }

  diagnose(domain: string): Observable<DomainDiagnosis> {
    return this.http
      .get<unknown>(`/api/domains/${encodeURIComponent(domain)}`)
      .pipe(map((body) => domainDiagnosisSchema.parse(body)));
  }

  async saveToken(token: string): Promise<void> {
    await firstValueFrom(this.http.put(TOKEN_URL, { token }));
  }

  async removeToken(): Promise<void> {
    await firstValueFrom(this.http.delete(TOKEN_URL));
  }
}
