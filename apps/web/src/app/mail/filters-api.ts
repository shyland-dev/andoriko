import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  filterCreatedSchema,
  filterPreviewSchema,
  mailboxRulesSchema,
  type FilterId,
  type FilterPreview,
  type FilterRequest,
  type MailboxId,
  type MailboxRules,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

const urlOf = (id: MailboxId, path: string) => `/api/mailboxes/${id}/${path}`;

@Injectable({ providedIn: 'root' })
export class FiltersApi {
  private readonly http = inject(HttpClient);

  rules(id: MailboxId): Observable<MailboxRules> {
    return this.http
      .get<unknown>(urlOf(id, 'rules'))
      .pipe(map((body) => mailboxRulesSchema.parse(body)));
  }

  async preview(id: MailboxId, request: FilterRequest): Promise<FilterPreview> {
    const response = this.http.post<unknown>(urlOf(id, 'filter-preview'), request);
    return filterPreviewSchema.parse(await firstValueFrom(response));
  }

  async create(id: MailboxId, request: FilterRequest): Promise<FilterId> {
    const response = this.http.post<unknown>(urlOf(id, 'filters'), request);
    return filterCreatedSchema.parse(await firstValueFrom(response)).id;
  }

  async update(id: MailboxId, filterId: FilterId, request: FilterRequest): Promise<void> {
    await firstValueFrom(this.http.put(urlOf(id, `filters/${filterId}`), request));
  }

  async remove(id: MailboxId, filterId: FilterId): Promise<void> {
    await firstValueFrom(this.http.delete(urlOf(id, `filters/${filterId}`)));
  }

  async setBlocked(id: MailboxId, sender: string, isBlocked: boolean): Promise<void> {
    await firstValueFrom(this.http.put(urlOf(id, 'blocked-senders'), { sender, isBlocked }));
  }
}
