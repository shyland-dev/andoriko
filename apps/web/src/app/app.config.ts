import { provideHttpClient } from '@angular/common/http';
import { provideBrowserGlobalErrorListeners, type ApplicationConfig } from '@angular/core';
import { provideRouter, TitleStrategy } from '@angular/router';
import { provideShyIcons, provideShyTheme } from '@shyland-dev/ui';
import {
  iconBoxArrowRight,
  iconCloudSlash,
  iconCopy,
  iconDownload,
  iconEye,
  iconEyeSlash,
  iconHouse,
  iconInbox,
  iconPalette,
  iconShieldLock,
  iconSignpostSplit,
} from '@shyland-dev/ui/icons';

import { routes } from './app.routes';
import { PageTitle } from './page-title';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(),
    provideRouter(routes),
    // Só os ícones registrados entram no bundle; os demais baixariam o catálogo inteiro.
    provideShyIcons(
      iconBoxArrowRight,
      iconCloudSlash,
      iconCopy,
      iconDownload,
      iconEye,
      iconEyeSlash,
      iconHouse,
      iconInbox,
      iconPalette,
      iconShieldLock,
      iconSignpostSplit,
    ),
    // A mesma chave é lida por public/theme-init.js.
    provideShyTheme({ storageKey: 'andoriko-theme' }),
    { provide: TitleStrategy, useClass: PageTitle },
  ],
};
