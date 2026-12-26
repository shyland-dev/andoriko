import type { HttpInterceptorFn } from '@angular/common/http';
import { isDevMode, type EnvironmentProviders } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { ReplaySubject } from 'rxjs';

const wanted = new ReplaySubject<void>(1);

/**
 * Guarda a interface neste aparelho. Só é chamado para quem entrou na conta: quem abre um link de
 * arquivo não precisa dela.
 */
export function keepAppOffline(): void {
  wanted.next();
}

/** O que é guardado está em `ngsw-config.json`: só arquivos da interface, nunca e-mail. */
export const provideAppCache = (): EnvironmentProviders =>
  // As opções são uma classe só no tipo: a documentação do Angular passa um objeto.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  provideServiceWorker('ngsw-worker.js', {
    enabled: !isDevMode(),
    registrationStrategy: () => wanted,
  });

/** A API não passa pelo service worker, que trocaria uma queda de rede por um erro 504. */
export const skipAppCache: HttpInterceptorFn = (request, next) =>
  next(request.clone({ setHeaders: { 'ngsw-bypass': 'true' } }));
