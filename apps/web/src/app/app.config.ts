import { provideHttpClient, withInterceptors } from '@angular/common/http';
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
  iconLaptop,
  iconPalette,
  iconPerson,
  iconPhone,
  iconShieldLock,
  iconSignpostSplit,
} from '@shyland-dev/ui/icons';

import { routes } from './app.routes';
import { PageTitle } from './page-title';
import { leaveWhenSessionEnds } from './session/session-ended';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([leaveWhenSessionEnds])),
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
      iconLaptop,
      iconPalette,
      iconPerson,
      iconPhone,
      iconShieldLock,
      iconSignpostSplit,
    ),
    // A mesma chave é lida por public/theme-init.js.
    provideShyTheme({ storageKey: 'andoriko-theme' }),
    { provide: TitleStrategy, useClass: PageTitle },
  ],
};
