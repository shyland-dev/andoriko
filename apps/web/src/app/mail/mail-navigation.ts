import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import type { MailboxId, MailView } from '@andoriko/contracts';
import { BadgeComponent, ButtonComponent, IconComponent } from '@shyland-dev/ui';
import { filter, map } from 'rxjs';

import { Commands, type Command } from '../commands/commands';
import { I18n } from '../i18n/i18n';
import { Live } from '../live/live';
import { FOLDER_ICONS, FOLDER_PATHS, MAIL_VIEWS } from './folders';
import { Mailboxes } from './mailboxes';

interface Folder {
  view: MailView | 'drafts';
  path: string;
  icon: string;
  count: number;
  /** A contagem é de envios com problema, e não de mensagens para ler. */
  isProblem: boolean;
}

/** Pastas e caixas, no menu do app. */
@Component({
  selector: 'app-mail-navigation',
  imports: [BadgeComponent, ButtonComponent, IconComponent, RouterLink, RouterLinkActive],
  templateUrl: './mail-navigation.html',
  styleUrl: './mail-navigation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailNavigation {
  private readonly mailboxes = inject(Mailboxes);
  private readonly router = inject(Router);

  protected readonly messages = inject(I18n).messages;
  protected readonly all = computed(() => this.mailboxes.all() ?? []);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** A caixa do endereço aberto. Vazia quando a lista junta todas. */
  protected readonly current = computed(() =>
    this.router.parseUrl(this.url()).queryParamMap.get('mailbox'),
  );
  /** As configurações também usam este menu, e nelas nenhuma caixa está aberta. */
  protected readonly isMailOpen = computed(() => {
    const [path] = this.url().split('?');
    return Object.values(FOLDER_PATHS).some((folder) => path === `/${folder}`);
  });
  protected readonly isUnified = computed(() => this.isMailOpen() && this.current() === null);
  protected readonly folders = computed(() => {
    const mailboxId = this.all().find(({ id }) => id === this.current())?.id;
    const countOf = (view: MailView) => {
      if (view === 'sent') return this.mailboxes.problems(mailboxId);
      return view === 'inbox' || view === 'spam' ? this.mailboxes.unread(view, mailboxId) : 0;
    };
    const folders = MAIL_VIEWS.map((view): Folder => ({
      view,
      path: `/${FOLDER_PATHS[view]}`,
      icon: FOLDER_ICONS[view],
      count: countOf(view),
      isProblem: view === 'sent',
    }));
    const drafts: Folder = {
      view: 'drafts',
      path: '/drafts',
      icon: 'file-earmark',
      count: 0,
      isProblem: false,
    };
    return folders.toSpliced(MAIL_VIEWS.indexOf('sent') + 1, 0, drafts);
  });

  constructor() {
    if (this.mailboxes.all() === undefined) void this.mailboxes.refresh();
    const { changes } = inject(Live);
    effect(() => {
      if (changes() > 0) void this.mailboxes.refresh();
    });
    inject(Commands).register(() => this.commands());
  }

  private commands(): Command[] {
    const messages = this.messages();
    const folders: Command[] = MAIL_VIEWS.map((view) => ({
      id: `folder-${view}`,
      label: messages[view].title,
      group: messages.commands.goTo,
      icon: FOLDER_ICONS[view],
      run: () => void this.router.navigate([`/${FOLDER_PATHS[view]}`]),
    }));
    folders.push({
      id: 'folder-drafts',
      label: messages.drafts.title,
      group: messages.commands.goTo,
      icon: 'file-earmark',
      run: () => void this.router.navigate(['/drafts']),
    });
    const mailboxes = this.all().map(({ id, name, addresses }) => ({
      id: `mailbox-${id}`,
      label: name,
      group: messages.commands.goTo,
      icon: 'mailbox',
      keywords: addresses,
      run: () => void this.router.navigate(['/'], { queryParams: { mailbox: id } }),
    }));
    return this.all().length > 1 ? [...folders, ...mailboxes] : folders;
  }

  protected unreadIn(mailboxId: MailboxId): number {
    return this.mailboxes.unread('inbox', mailboxId);
  }
}
