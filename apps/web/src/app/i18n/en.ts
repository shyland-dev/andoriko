import type { Messages } from './pt-br';

export const en: Messages = {
  common: {
    retry: 'Try again',
    backHome: 'Back to home',
  },
  shell: {
    navigation: 'Menu',
    openNavigation: 'Open menu',
    closeNavigation: 'Close menu',
    skipToContent: 'Skip to content',
  },
  home: {
    title: 'Home',
    emptyHeading: 'No mailboxes here yet',
    emptyDescription: 'Andoriko is under construction. Mailboxes arrive in the next phases.',
  },
  health: {
    title: 'Installation status',
    loading: 'Checking the installation',
    database: 'Database',
    storage: 'Files',
    ok: 'Working',
    unavailable: 'Unavailable',
    errorHeading: 'Could not check the installation',
    errorDescription: 'Check your connection and that the Worker is deployed.',
  },
  appearance: {
    title: 'Appearance and language',
    theme: 'Theme',
    light: 'Light',
    system: 'System',
    dark: 'Dark',
    language: 'Language',
  },
  notFound: {
    title: 'Page not found',
    description: 'The address may have changed or be incomplete.',
  },
};
