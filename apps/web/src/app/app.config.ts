import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject, provideBrowserGlobalErrorListeners, type ApplicationConfig } from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import {
  provideShyIcons,
  provideShyTheme,
  SHY_SNACKBAR_CONFIG,
  SHY_SNACKBAR_DEFAULTS,
  type ShySnackbarConfig,
} from '@shyland-dev/ui';
import {
  iconActivity,
  iconArchive,
  iconArrowClockwise,
  iconArrowLeft,
  iconBoxArrowRight,
  iconCheckSquare,
  iconChevronDown,
  iconCloudSlash,
  iconCommand,
  iconCopy,
  iconDownload,
  iconEnvelope,
  iconEnvelopeOpen,
  iconExclamationOctagon,
  iconExclamationTriangle,
  iconEye,
  iconEyeSlash,
  iconFileEarmark,
  iconFunnel,
  iconImage,
  iconInbox,
  iconLaptop,
  iconMailbox,
  iconPalette,
  iconPaperclip,
  iconPerson,
  iconPhone,
  iconSearch,
  iconShieldCheck,
  iconShieldLock,
  iconSignpostSplit,
  iconSquare,
  iconStar,
  iconStarFill,
  iconThreeDots,
  iconTrash,
  iconXLg,
} from '@shyland-dev/ui/icons';

import { routes } from './app.routes';
import { I18n } from './i18n/i18n';
import { PageTitle } from './page-title';
import { leaveWhenSessionEnds } from './session/session-ended';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([leaveWhenSessionEnds])),
    provideRouter(routes, withComponentInputBinding()),
    // Só os ícones registrados entram no bundle; os demais baixariam o catálogo inteiro.
    provideShyIcons(
      iconActivity,
      iconArchive,
      iconArrowClockwise,
      iconArrowLeft,
      iconBoxArrowRight,
      iconCheckSquare,
      iconChevronDown,
      iconCloudSlash,
      iconCommand,
      iconCopy,
      iconDownload,
      iconEnvelope,
      iconEnvelopeOpen,
      iconExclamationOctagon,
      iconExclamationTriangle,
      iconEye,
      iconEyeSlash,
      iconFileEarmark,
      iconFunnel,
      iconImage,
      iconInbox,
      iconLaptop,
      iconMailbox,
      iconPalette,
      iconPaperclip,
      iconPerson,
      iconPhone,
      iconSearch,
      iconShieldCheck,
      iconShieldLock,
      iconSignpostSplit,
      iconSquare,
      iconStar,
      iconStarFill,
      iconThreeDots,
      iconTrash,
      iconXLg,
    ),
    // A mesma chave é lida por public/theme-init.js.
    provideShyTheme({ storageKey: 'andoriko-theme' }),
    {
      provide: SHY_SNACKBAR_CONFIG,
      // A lib lê o texto uma vez: ao trocar de idioma, ele muda na próxima visita.
      useFactory: (): ShySnackbarConfig => ({
        ...SHY_SNACKBAR_DEFAULTS,
        dismissLabel: inject(I18n).messages().common.close,
      }),
    },
    { provide: TitleStrategy, useClass: PageTitle },
  ],
};
