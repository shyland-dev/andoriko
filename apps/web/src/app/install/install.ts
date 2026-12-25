import { computed, DestroyRef, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import {
  DialogService,
  OverlayService,
  SnackbarService,
  type ShySnackbarRef,
} from '@shyland-dev/ui';

import { Composer } from '../compose/composer';
import { I18n } from '../i18n/i18n';
import { Session } from '../session/session';
import { installPrompt } from './install-prompt';

const STORAGE_KEY = 'andoriko-install-declined-at';
/** Quem recusa só vê o convite de novo depois disto. O botão do menu continua. */
const REST = 14 * 24 * 60 * 60 * 1000;
/** Deixa a pessoa ver a tela que acabou de abrir. */
const INVITE_AFTER = 4_000;

/** O iPad se apresenta como Mac, mas tem toque. */
function isAppleMobile({ userAgent, maxTouchPoints }: Navigator): boolean {
  return (
    /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  );
}

function isInstalled(view: Window): boolean {
  const { standalone } = view.navigator as Navigator & { standalone?: boolean };
  return standalone === true || view.matchMedia('(display-mode: standalone)').matches;
}

/** Convida a instalar o app e abre a instalação do navegador. */
@Injectable({ providedIn: 'root' })
export class Install {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly composer = inject(Composer);
  private readonly dialog = inject(DialogService);
  private readonly messages = inject(I18n).messages;
  private readonly overlay = inject(OverlayService);
  private readonly session = inject(Session);
  private readonly snackbar = inject(SnackbarService);

  /** iPhone ou iPad com o Andoriko aberto pelo navegador. */
  readonly needsSteps =
    this.view !== null && isAppleMobile(this.view.navigator) && !isInstalled(this.view);
  private readonly wasInvited = signal(false);
  private invitation: ShySnackbarRef | undefined;

  /** O iPhone e o iPad não deixam a página abrir a instalação: a pessoa segue um passo a passo. */
  readonly isAvailable = computed(() => installPrompt() !== undefined || this.needsSteps);

  constructor() {
    const finish = () => {
      installPrompt.set(undefined);
      this.withdraw();
      this.snackbar.show(this.messages().install.done, { intent: 'success' });
    };
    this.view?.addEventListener('appinstalled', finish);
    inject(DestroyRef).onDestroy(() => this.view?.removeEventListener('appinstalled', finish));

    effect((onCleanup) => {
      // No celular o convite cobriria o botão de enviar e o fim do menu.
      if (this.composer.isOpen() || this.overlay.modalOpen()) {
        this.withdraw();
        return;
      }
      if (!this.isAvailable() || this.session.user() === undefined || this.wasInvited()) return;
      if (Date.now() - Number(localStorage.getItem(STORAGE_KEY) ?? 0) < REST) return;
      const timer = setTimeout(() => void this.invite(), INVITE_AFTER);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }

  /** Abre a instalação do navegador, ou mostra os passos onde ela não existe. */
  async start(): Promise<void> {
    this.withdraw();
    const prompt = installPrompt();
    if (prompt !== undefined) {
      installPrompt.set(undefined);
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'dismissed') this.rest();
    } else if (this.needsSteps) {
      this.rest();
      const { action, gotIt, steps } = this.messages().install;
      await this.dialog.alert({ title: action, message: steps, okLabel: gotIt });
    }
  }

  /** O convite fica até a pessoa responder. */
  private async invite(): Promise<void> {
    this.wasInvited.set(true);
    const { action, invitation: message } = this.messages().install;
    const invitation = this.snackbar.show(message, { action: { label: action }, duration: 0 });
    this.invitation = invitation;
    const reason = await invitation.closed;
    // Retirado por nós, e não recusado.
    if (this.invitation !== invitation) return;
    this.invitation = undefined;
    if (reason === 'action') await this.start();
    else this.rest();
  }

  private withdraw(): void {
    const { invitation } = this;
    this.invitation = undefined;
    invitation?.dismiss();
  }

  private rest(): void {
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
  }
}
