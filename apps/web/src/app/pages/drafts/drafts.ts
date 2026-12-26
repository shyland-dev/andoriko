import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { DraftId, DraftList } from '@andoriko/contracts';
import {
  AlertComponent,
  ButtonComponent,
  EmptyStateComponent,
  IconButtonComponent,
  IconComponent,
  SkeletonComponent,
} from '@shyland-dev/ui';

import { Compact } from '../../compact';
import { Composer } from '../../compose/composer';
import { DraftApi } from '../../compose/draft-api';
import { I18n } from '../../i18n/i18n';
import { Live } from '../../live/live';
import { describeDate } from '../../mail/describe-date';

/** Mensagens começadas e não enviadas. Só a própria pessoa as vê. */
@Component({
  selector: 'app-drafts',
  imports: [
    AlertComponent,
    ButtonComponent,
    EmptyStateComponent,
    IconButtonComponent,
    IconComponent,
    SkeletonComponent,
  ],
  templateUrl: './drafts.html',
  styleUrl: './drafts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Drafts {
  private readonly api = inject(DraftApi);
  private readonly i18n = inject(I18n);
  private readonly drafts = signal<DraftList['drafts'] | undefined>(undefined);
  private lastRead = 0;

  protected readonly composer = inject(Composer);
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly messages = this.i18n.messages;
  protected readonly hasFailed = signal(false);
  protected readonly rows = computed(() => {
    const { drafts } = this.messages();
    const locale = this.i18n.locale();
    return this.drafts()
      ?.filter(({ id }) => !this.composer.hidden().has(id))
      .map((draft) => ({
        ...draft,
        to: draft.people.join(', ') || drafts.noRecipients,
        subject: draft.subject || drafts.noSubject,
        updated: describeDate(draft.updatedAt, locale),
      }));
  });

  constructor() {
    const { changes } = inject(Live);
    effect(() => {
      changes();
      this.composer.changes();
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    const read = (this.lastRead += 1);
    this.hasFailed.set(false);
    try {
      const drafts = await this.api.list();
      if (read === this.lastRead) this.drafts.set(drafts);
    } catch {
      if (read === this.lastRead) this.hasFailed.set(true);
    }
  }

  protected open(id: DraftId): void {
    void this.composer.open(id);
  }

  protected discard(id: DraftId): void {
    void this.composer.discardSaved(id);
  }
}
