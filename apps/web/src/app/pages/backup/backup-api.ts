import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { backupListSchema, type Backup } from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const URL = '/api/backups';

@Injectable({ providedIn: 'root' })
export class BackupApi {
  private readonly http = inject(HttpClient);

  list(): Observable<Backup[]> {
    return this.http.get<unknown>(URL).pipe(map((body) => backupListSchema.parse(body).backups));
  }

  async start(): Promise<void> {
    await firstValueFrom(this.http.post(URL, null));
  }
}
