import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { activityPageSchema, type ActivityId, type ActivityPage } from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ActivitiesApi {
  private readonly http = inject(HttpClient);

  async list(cursor: ActivityId | null): Promise<ActivityPage> {
    const params = cursor === null ? {} : { cursor };
    return activityPageSchema.parse(
      await firstValueFrom(this.http.get<unknown>('/api/activities', { params })),
    );
  }
}
