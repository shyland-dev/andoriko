import { Location } from '@angular/common';
import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { OverlayService, SnackbarService } from '@shyland-dev/ui';

import { Composer } from '../compose/composer';
import { Uploads } from '../compose/uploads';
import { I18n } from '../i18n/i18n';
import { RELOAD_AT } from '../session/session';

const CHECK_EVERY = 60 * 60 * 1000;

/** Avisa que há versão nova e só troca quando a pessoa pede, com tudo salvo. */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private readonly composer = inject(Composer);
  private readonly document = inject(DOCUMENT);
  private readonly location = inject(Location);
  private readonly messages = inject(I18n).messages;
  private readonly reloadAt = inject(RELOAD_AT);
  private readonly snackbar = inject(SnackbarService);
  private readonly updates = inject(SwUpdate);
  private readonly uploads = inject(Uploads);

  private readonly readyState = signal(false);
  private readonly wasAnswered = signal(false);
  private checkedAt = Date.now();

  /** A versão nova já está guardada, e falta recarregar. */
  readonly isReady = this.readyState.asReadonly();

  private readonly overlay = inject(OverlayService);

  /** O aviso está na tela. No celular ele cobriria o botão de enviar. */
  readonly isOffering = computed(
    () =>
      this.readyState() &&
      !this.wasAnswered() &&
      !this.composer.isOpen() &&
      !this.overlay.modalOpen(),
  );

  constructor() {
    if (!this.updates.isEnabled) return;
    this.updates.versionUpdates.pipe(takeUntilDestroyed()).subscribe(({ type }) => {
      if (type === 'VERSION_READY') this.readyState.set(true);
    });
    // Falta um arquivo da versão em uso, e o servidor já não o tem.
    this.updates.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => {
      this.readyState.set(true);
    });

    const check = () => {
      if (this.document.hidden || Date.now() - this.checkedAt < CHECK_EVERY) return;
      this.checkedAt = Date.now();
      // Sem rede, a próxima volta à aba tenta de novo.
      this.updates.checkForUpdate().catch(() => undefined);
    };
    const timer = setInterval(check, CHECK_EVERY);
    this.document.addEventListener('visibilitychange', check);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', check);
    });

    effect((onCleanup) => {
      if (this.isOffering()) onCleanup(untracked(() => this.offer()));
    });
  }

  /** Recarrega na versão nova. O que não foi salvo segura a troca. */
  async apply(): Promise<void> {
    if (this.uploads.isActive() || !(await this.composer.close())) {
      this.snackbar.show(this.messages().updates.blocked, { intent: 'danger' });
      return;
    }
    this.reloadAt(this.currentPath());
  }

  /**
   * Um endereço que não existe aqui pode ser de uma versão mais nova que a guardada, como o de um
   * link que chegou por e-mail. Se houver uma, abre o mesmo endereço nela.
   */
  async retryOnNewVersion(): Promise<void> {
    if (!this.updates.isEnabled) return;
    const path = this.currentPath();
    const found = await this.updates.checkForUpdate().catch(() => false);
    if (!found && !this.readyState()) return;
    if (this.currentPath() !== path || this.composer.isOpen() || this.uploads.isActive()) return;
    this.reloadAt(path);
  }

  /** Com o que vem depois do `#`: é onde vai o token dos links. */
  private currentPath(): string {
    return this.location.path(true) || '/';
  }

  /** O aviso fica até a pessoa responder. Devolve como retirá-lo antes disso. */
  private offer(): () => void {
    const { action, ready } = this.messages().updates;
    const notice = this.snackbar.show(ready, {
      action: { label: action },
      // Os botões das páginas ficam no começo da linha.
      align: 'end',
      duration: 0,
    });
    let isWithdrawn = false;
    void notice.closed.then((reason) => {
      if (isWithdrawn) return;
      this.wasAnswered.set(true);
      if (reason === 'action') void this.apply();
    });
    return () => {
      isWithdrawn = true;
      notice.dismiss();
    };
  }
}
