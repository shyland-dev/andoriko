import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  mailboxCreatedSchema,
  managedMailboxListSchema,
  type MailboxId,
  type MailboxStatus,
  type ManagedMailbox,
  type UserId,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const URL = '/api/managed-mailboxes';

@Injectable({ providedIn: 'root' })
export class ManagedMailboxesApi {
  private readonly http = inject(HttpClient);

  list(): Observable<ManagedMailbox[]> {
    return this.http
      .get<unknown>(URL)
      .pipe(map((body) => managedMailboxListSchema.parse(body).mailboxes));
  }

  async create(name: string): Promise<MailboxId> {
    const body = await firstValueFrom(this.http.post<unknown>(URL, { name }));
    return mailboxCreatedSchema.parse(body).id;
  }

  async rename(id: MailboxId, name: string): Promise<void> {
    await firstValueFrom(this.http.put(`${URL}/${id}/name`, { name }));
  }

  async changeStatus(id: MailboxId, status: MailboxStatus): Promise<void> {
    await firstValueFrom(this.http.put(`${URL}/${id}/status`, { status }));
  }

  async addAddress(id: MailboxId, address: string): Promise<void> {
    await firstValueFrom(this.http.post(`${URL}/${id}/addresses`, { address }));
  }

  async removeAddress(id: MailboxId, address: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${URL}/${id}/addresses/${encodeURIComponent(address)}`));
  }

  async addMember(id: MailboxId, userId: UserId): Promise<void> {
    await firstValueFrom(this.http.put(`${URL}/${id}/members/${userId}`, null));
  }

  async removeMember(id: MailboxId, userId: UserId): Promise<void> {
    await firstValueFrom(this.http.delete(`${URL}/${id}/members/${userId}`));
  }
}
