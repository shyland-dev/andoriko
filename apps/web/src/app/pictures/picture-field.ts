import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { pictureSavedSchema, type PictureId } from '@andoriko/contracts';
import {
  AvatarComponent,
  ButtonComponent,
  DialogService,
  IconButtonComponent,
  IconComponent,
  type ShyOverlayRef,
} from '@shyland-dev/ui';
import { firstValueFrom } from 'rxjs';

import { Compact } from '../compact';
import { injectRequest } from '../forms/request';
import { SettingsSection } from '../forms/settings-section';
import { I18n } from '../i18n/i18n';
import { PictureCanvas } from './picture-canvas';
import { pictureUrl } from './picture-url';

type Action = 'upload' | 'avatar' | 'remove';

/** A foto de uma pessoa ou caixa: mostra a atual, envia outra, cria um avatar e tira. */
@Component({
  selector: 'app-picture-field',
  imports: [AvatarComponent, ButtonComponent, IconButtonComponent, IconComponent, SettingsSection],
  templateUrl: './picture-field.html',
  styleUrl: './picture-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureField {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(DialogService);
  private readonly canvas = inject(PictureCanvas);
  private readonly destroyRef = inject(DestroyRef);
  /** Enquanto um diálogo abre ou está aberto, um segundo toque não abre outro. */
  private isChoosing = false;

  readonly name = input.required<string>();
  readonly description = input.required<string>();
  readonly picture = input.required<PictureId | null>();
  /** Endereço da API que troca (`PUT`) e tira (`DELETE`) esta foto. */
  readonly endpoint = input.required<string>();
  readonly changed = output<PictureId | null>();

  protected readonly messages = inject(I18n).messages;
  protected readonly isCompact = inject(Compact).isCompact;
  protected readonly request = injectRequest();
  protected readonly problem = signal<'unreadable' | 'unknown' | undefined>(undefined);
  /** O que está sendo salvo, e o que acabou de ser, para quem usa leitor de tela. */
  protected readonly running = signal<Action | undefined>(undefined);
  protected readonly done = signal<'saved' | 'removed' | undefined>(undefined);
  protected readonly url = computed(() => pictureUrl(this.picture()));
  protected readonly error = computed(() => {
    const { picture, requestErrors } = this.messages();
    const problem = this.problem();
    if (problem === undefined) return this.request.error();
    return problem === 'unreadable' ? picture.unreadable : requestErrors.unknown;
  });
  protected readonly status = computed(() => {
    const texts = this.messages().picture;
    const done = this.done();
    if (this.request.sending()) return texts.saving;
    return done && texts[done];
  });
  protected readonly actions = computed(() => {
    const { upload, avatar, remove } = this.messages().picture;
    return [
      { kind: 'upload', icon: 'camera', label: upload, intent: 'neutral' },
      { kind: 'avatar', icon: 'palette', label: avatar, intent: 'neutral' },
      ...(this.picture() === null
        ? []
        : [{ kind: 'remove', icon: 'trash', label: remove, intent: 'danger' } as const]),
    ] as const;
  });

  protected act(kind: Action, picker: HTMLInputElement): void {
    if (this.request.sending() || this.isChoosing) return;
    if (kind === 'upload') picker.click();
    else if (kind === 'avatar') void this.createAvatar();
    else void this.remove();
  }

  protected async pick(picker: HTMLInputElement): Promise<void> {
    const [file] = picker.files ?? [];
    // Sem isto, escolher o mesmo arquivo outra vez não avisaria.
    picker.value = '';
    if (file === undefined) return;
    await this.choose('upload', async () => {
      const image = await this.canvas.read(file);
      if (image === undefined) {
        this.problem.set('unreadable');
        return undefined;
      }
      const { CropDialog } = await import('./crop-dialog');
      return () => this.dialog.open(CropDialog, { data: image });
    });
  }

  private createAvatar(): Promise<void> {
    return this.choose('avatar', async () => {
      const { AvatarDialog } = await import('./avatar-dialog');
      return () => this.dialog.open(AvatarDialog);
    });
  }

  /** Prepara e abre um diálogo, e salva a imagem com que ele fecha. Sair da página o fecha. */
  private async choose(
    action: Action,
    prepare: () => Promise<(() => ShyOverlayRef) | undefined>,
  ): Promise<void> {
    this.clear();
    this.isChoosing = true;
    let picture: unknown;
    try {
      const open = await prepare();
      if (open === undefined || this.destroyRef.destroyed) return;
      const dialog = open();
      const forget = this.destroyRef.onDestroy(() => void dialog.close());
      picture = await dialog.closed;
      forget();
    } catch {
      this.problem.set('unknown');
    } finally {
      this.isChoosing = false;
    }
    if (picture instanceof Blob) await this.save(picture, action);
  }

  private async save(picture: Blob, action: Action): Promise<void> {
    this.running.set(action);
    const result = await this.request.run(async () => {
      const body = await firstValueFrom(this.http.put<unknown>(this.endpoint(), picture));
      return pictureSavedSchema.parse(body).picture;
    });
    if (!result.ok) return;
    this.done.set('saved');
    this.changed.emit(result.value);
  }

  private async remove(): Promise<void> {
    this.clear();
    const { removal, remove } = this.messages().picture;
    const isSure = await this.dialog.confirm({
      title: removal.title,
      message: removal.warning,
      intent: 'danger',
      confirmLabel: remove,
      cancelLabel: this.messages().common.cancel,
    });
    if (!isSure) return;
    this.running.set('remove');
    const { ok } = await this.request.run(() => firstValueFrom(this.http.delete(this.endpoint())));
    if (!ok) return;
    this.done.set('removed');
    this.changed.emit(null);
  }

  private clear(): void {
    this.problem.set(undefined);
    this.done.set(undefined);
    this.request.clear();
  }
}
