import type { Route, Routes } from '@angular/router';

import { FOLDER_PATHS, MAIL_VIEWS } from './mail/folders';
import type { PageKey } from './page-title';
import { requireStatus } from './session/session-guard';

export const routes: Routes = [
  ...MAIL_VIEWS.map((view): Route => ({
    path: FOLDER_PATHS[view],
    pathMatch: 'full',
    title: view satisfies PageKey,
    data: { view },
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/mail/mail').then((module) => module.Mail),
  })),
  {
    path: 'drafts',
    title: 'drafts' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/drafts/drafts').then((module) => module.Drafts),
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
    path: 'settings/signatures',
    title: 'signatures' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/signatures/signatures').then((module) => module.Signatures),
  },
  {
    path: 'settings/spam',
    title: 'spamSettings' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/spam-settings/spam-settings').then((module) => module.SpamSettings),
  },
  {
    path: 'settings/retention',
    title: 'retention' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/retention/retention').then((module) => module.Retention),
  },
  {
    path: 'settings/filters',
    title: 'filters' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/filters/filters').then((module) => module.Filters),
  },
  {
    path: 'settings/import',
    title: 'importMail' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/import-mail/import-mail').then((module) => module.ImportMail),
  },
  {
    path: 'settings/export',
    title: 'exportMail' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/export-mail/export-mail').then((module) => module.ExportMail),
  },
  {
    path: 'settings/domains',
    title: 'domains' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'owner')],
    loadComponent: () => import('./pages/domains/domains').then((module) => module.Domains),
  },
  {
    path: 'settings/domains/:domain',
    title: 'domains' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'owner')],
    loadComponent: () =>
      import('./pages/domains/domain-check').then((module) => module.DomainCheck),
  },
  {
    path: 'settings/domains/:domain/receiving',
    title: 'domains' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'owner')],
    loadComponent: () =>
      import('./pages/domains/connect-receiving').then((module) => module.ConnectReceiving),
  },
  {
    path: 'settings/sending',
    title: 'sendingDomains' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'owner')],
    loadComponent: () => import('./pages/sending/sending').then((module) => module.Sending),
  },
  {
    path: 'settings/overview',
    title: 'overview' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () => import('./pages/overview/overview').then((module) => module.OverviewPage),
  },
  {
    path: 'settings/backup',
    title: 'backup' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () => import('./pages/backup/backup').then((module) => module.BackupPage),
  },
  {
    path: 'settings/mailboxes',
    title: 'managedMailboxes' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () =>
      import('./pages/managed-mailboxes/managed-mailboxes').then(
        (module) => module.ManagedMailboxes,
      ),
  },
  {
    path: 'settings/mailboxes/:id',
    title: 'managedMailboxes' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () =>
      import('./pages/managed-mailboxes/managed-mailbox').then(
        (module) => module.ManagedMailboxPage,
      ),
  },
  {
    path: 'settings/people',
    title: 'people' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () => import('./pages/people/people').then((module) => module.People),
  },
  {
    path: 'settings/activities',
    title: 'activities' satisfies PageKey,
    canActivate: [requireStatus('signed_in', 'admin')],
    loadComponent: () =>
      import('./pages/activities/activities').then((module) => module.Activities),
  },
  {
    path: 'settings/security',
    title: 'security' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () => import('./pages/security/security').then((module) => module.Security),
  },
  {
    path: 'settings/installation',
    title: 'health' satisfies PageKey,
    canActivate: [requireStatus('signed_in')],
    loadComponent: () =>
      import('./pages/installation/installation').then((module) => module.Installation),
  },
  {
    path: 'recover',
    title: 'recover' satisfies PageKey,
    canActivate: [requireStatus('signed_out')],
    loadComponent: () => import('./pages/recover/recover').then((module) => module.Recover),
  },
  {
    path: 'forgot-password',
    title: 'forgotPassword' satisfies PageKey,
    canActivate: [requireStatus('signed_out')],
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password').then((module) => module.ForgotPassword),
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
    // Para quem recebeu um link: abre sem conta.
    path: 'file/:id',
    title: 'sharedFile' satisfies PageKey,
    loadComponent: () =>
      import('./pages/shared-file/shared-file').then((module) => module.SharedFilePage),
  },
  {
    // Para quem ainda não tem conta. A página trata quem já entrou.
    path: 'invite',
    title: 'invite' satisfies PageKey,
    loadComponent: () => import('./pages/invite/invite').then((module) => module.InvitePage),
  },
  {
    // Os links que vão por e-mail abrem com ou sem sessão.
    path: 'reset-password',
    title: 'resetPassword' satisfies PageKey,
    loadComponent: () =>
      import('./pages/reset-password/reset-password').then((module) => module.ResetPassword),
  },
  {
    path: 'confirm-recovery-email',
    title: 'confirmRecoveryEmail' satisfies PageKey,
    loadComponent: () =>
      import('./pages/confirm-recovery-email/confirm-recovery-email').then(
        (module) => module.ConfirmRecoveryEmail,
      ),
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
