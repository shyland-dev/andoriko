import { signal } from '@angular/core';

/** O pedido de instalação do Chrome, do Edge e do Android, que não está nos tipos do TypeScript. */
export interface InstallPrompt {
  prompt: () => Promise<unknown>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** O pedido guardado. Só vale uma vez: depois de usado, o navegador manda outro se ainda couber. */
export const installPrompt = signal<InstallPrompt | undefined>(undefined);

/** Chamado antes de o app subir, porque o navegador pode avisar antes disso. */
export function listenForInstallPrompt(target: Window): void {
  target.addEventListener('beforeinstallprompt', (event) => {
    // Sem isto o Chrome do celular mostra a barra dele, na hora que ele escolher.
    event.preventDefault();
    installPrompt.set(event as Event & InstallPrompt);
  });
}
