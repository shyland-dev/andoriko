import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AlertComponent } from '@shyland-dev/ui';

/** Bloco de uma página de ajustes: título, explicação, erro da API e conteúdo. */
@Component({
  selector: 'app-settings-section',
  imports: [AlertComponent],
  templateUrl: './settings-section.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSection {
  readonly heading = input.required<string>();
  readonly description = input<string>();
  readonly error = input<string>();
}
