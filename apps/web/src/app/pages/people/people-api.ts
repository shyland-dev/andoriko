import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  inviteCreatedSchema,
  peopleSchema,
  type InviteCreated,
  type InviteId,
  type InviteRequest,
  type People,
  type PersonStatus,
  type Role,
  type UserId,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const URL = '/api/people';

@Injectable({ providedIn: 'root' })
export class PeopleApi {
  private readonly http = inject(HttpClient);

  list(): Observable<People> {
    return this.http.get<unknown>(URL).pipe(map((body) => peopleSchema.parse(body)));
  }

  async changeRole(id: UserId, role: Role): Promise<void> {
    await firstValueFrom(this.http.put(`${URL}/${id}/role`, { role }));
  }

  async changeStatus(id: UserId, status: PersonStatus): Promise<void> {
    await firstValueFrom(this.http.put(`${URL}/${id}/status`, { status }));
  }

  async invite(request: InviteRequest): Promise<InviteCreated> {
    const body = await firstValueFrom(this.http.post<unknown>(`${URL}/invites`, request));
    return inviteCreatedSchema.parse(body);
  }

  async cancelInvite(id: InviteId): Promise<void> {
    await firstValueFrom(this.http.delete(`${URL}/invites/${id}`));
  }
}
