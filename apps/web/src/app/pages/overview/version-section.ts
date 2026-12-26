import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { versionInfoSchema } from '@andoriko/contracts';
import { AlertComponent, ButtonComponent, SkeletonComponent } from '@shyland-dev/ui';
import { map } from 'rxjs';

import { SettingsSection } from '../../forms/settings-section';
import { I18n } from '../../i18n/i18n';

const NOTES = 'https://github.com/shyland-dev/andoriko/releases/tag/v';
const COMMANDS = 'git pull\npnpm install\npnpm andoriko install';

/** Versão instalada e, se houver, a nova. Atualizar é sempre escolha de quem administra. */
@Component({
  selector: 'app-version-section',
  imports: [AlertComponent, ButtonComponent, SettingsSection, SkeletonComponent],
  templateUrl: './version-section.html',
  styleUrl: './version-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VersionSection {
  private readonly http = inject(HttpClient);

  protected readonly messages = inject(I18n).messages;
  protected readonly info = rxResource({
    stream: () =>
      this.http.get<unknown>('/api/version').pipe(map((body) => versionInfoSchema.parse(body))),
  });
  protected readonly view = computed(() => {
    if (!this.info.hasValue()) return undefined;
    const { installed, latest, isOutdated, installedBy } = this.info.value();
    const texts = this.messages().overview.version;
    return {
      installed: texts.installed(installed),
      status: latest === null ? texts.unknown : texts.upToDate,
      outdated:
        latest !== null && isOutdated
          ? {
              text: texts.available(latest),
              notes: `${NOTES}${latest}`,
              howTo: installedBy === 'button' ? texts.howToByButton : texts.howTo,
              commands: installedBy === 'button' ? undefined : COMMANDS,
            }
          : undefined,
    };
  });
}
