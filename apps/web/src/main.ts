import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { listenForInstallPrompt } from './app/install/install-prompt';

listenForInstallPrompt(window);

bootstrapApplication(App, appConfig).catch((error: unknown) => {
  console.error(error);
});
