import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { Activity, ActivityId } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  EmptyStateComponent,
  IconComponent,
  ListComponent,
  ListItemComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { I18n } from '../../i18n/i18n';
import { describeDate, describeMoment } from '../../mail/describe-date';
import { ActivitiesApi } from './activities-api';
import { describeActivity } from './describe-activity';

/** O que foi feito na administração. Só quem administra abre. */
@Component({
  selector: 'app-activities',
  imports: [
    AlertComponent,
    ButtonComponent,
    EmptyStateComponent,
    IconComponent,
    ListComponent,
    ListItemComponent,
    SkeletonComponent,
  ],
  templateUrl: './activities.html',
  styleUrl: './activities.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Activities {
  private readonly api = inject(ActivitiesApi);
  private readonly i18n = inject(I18n);
  private readonly loaded = signal<Activity[] | undefined>(undefined);
  private readonly nextCursor = signal<ActivityId | null>(null);

  protected readonly messages = this.i18n.messages;
  protected readonly isLoading = signal(false);
  protected readonly hasFailed = signal(false);
  protected readonly hasMore = computed(() => this.nextCursor() !== null);
  protected readonly rows = computed(() => {
    const locale = this.i18n.locale();
    const messages = this.messages();
    return this.loaded()?.map(({ id, actorName, event, occurredAt }) => ({
      id,
      actorName,
      ...describeActivity(event, messages, this.i18n.locale()),
      date: { ...describeDate(occurredAt, locale), short: describeMoment(occurredAt, locale) },
    }));
  });

  constructor() {
    void this.load();
  }

  /** Lê a página seguinte. Depois de uma falha, repete a que faltou. */
  protected async load(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.hasFailed.set(false);
    try {
      const { activities, nextCursor } = await this.api.list(this.nextCursor());
      this.loaded.update((loaded = []) => [...loaded, ...activities]);
      this.nextCursor.set(nextCursor);
    } catch {
      this.hasFailed.set(true);
    } finally {
      this.isLoading.set(false);
    }
  }
}
