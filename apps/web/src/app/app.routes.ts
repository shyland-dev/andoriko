import type { Routes } from '@angular/router';

import type { PageKey } from './page-title';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'home' satisfies PageKey,
    loadComponent: () => import('./pages/home/home').then((module) => module.Home),
  },
  {
    path: 'settings/appearance',
    title: 'appearance' satisfies PageKey,
    loadComponent: () =>
      import('./pages/appearance/appearance').then((module) => module.Appearance),
  },
  {
    path: '**',
    title: 'notFound' satisfies PageKey,
    loadComponent: () => import('./pages/not-found/not-found').then((module) => module.NotFound),
  },
];
