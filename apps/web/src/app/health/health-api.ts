import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { healthSchema, type Health } from '@andoriko/contracts';
import { catchError, map, of, throwError, type Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class HealthApi {
  private readonly http = inject(HttpClient);

  /** Com 503 a API também diz qual parte falhou, então esse corpo é uma resposta válida. */
  read(): Observable<Health> {
    return this.http.get<unknown>('/api/health').pipe(
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 503
          ? of<unknown>(error.error)
          : throwError(() => error),
      ),
      map((body) => healthSchema.parse(body)),
    );
  }
}
