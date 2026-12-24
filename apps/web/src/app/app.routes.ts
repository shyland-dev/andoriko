import type { Routes } from '@angular/router';

import type { PageKey } from './page-title';
import { requireStatus } from './session/session-guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'home' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/home/home').then((module) => module.Home),
  },
  {
    path: 'settings/account',
    title: 'account' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/account/account').then((module) => module.Account),
  },
  {
    path: 'settings/appearance',
    title: 'appearance' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/appearance/appearance').then((module) => module.Appearance),
  },
  {
    path: 'settings/security',
    title: 'security' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/security/security').then((module) => module.Security),
  },
  {
    path: 'recover',
    title: 'recover' satisfies PageKey,
    canActivate: [requireStatus('signed_out')],
    loadComponent: () => import('./pages/recover/recover').then((module) => module.Recover),
  },
  {
    path: 'login',
    title: 'signIn' satisfies PageKey,
    canActivate: [requireStatus('signed_out')],
    loadComponent: () => import('./pages/sign-in/sign-in').then((module) => module.SignIn),
  },
  {
    path: 'setup',
    title: 'setup' satisfies PageKey,
    canActivate: [requireStatus('setup')],
    loadComponent: () => import('./pages/setup/setup').then((module) => module.Setup),
  },
  {
    path: 'unavailable',
    title: 'unavailable' satisfies PageKey,
    loadComponent: () =>
      import('./pages/unavailable/unavailable').then((module) => module.Unavailable),
  },
  {
    path: '**',
    title: 'notFound' satisfies PageKey,
    loadComponent: () => import('./pages/not-found/not-found').then((module) => module.NotFound),
  },
];
