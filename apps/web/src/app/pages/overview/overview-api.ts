import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { overviewSchema, type Overview } from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const URL = '/api/overview';

@Injectable({ providedIn: 'root' })
export class OverviewApi {
  private readonly http = inject(HttpClient);

  read(): Observable<Overview> {
    // O navegador conta os minutos ao contrário: positivo é atrás de UTC. O `+ 0` evita o "-0".
    const offset = -new Date().getTimezoneOffset() + 0;
    return this.http
      .get<unknown>(URL, { params: { offset } })
      .pipe(map((body) => overviewSchema.parse(body)));
  }

  async retry(id: string): Promise<void> {
    await firstValueFrom(this.http.post(`${URL}/failed-deliveries/${id}/retry`, null));
  }
}
