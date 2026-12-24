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
  email: {
    label: 'Email',
    invalid: 'Enter a valid email',
  },
  password: {
    label: 'Password',
    show: 'Show password',
    hide: 'Hide password',
    required: 'Enter your password',
    newHint: (minimum) => `At least ${minimum.toString()} characters. A phrase works.`,
    tooShort: (minimum) => `Use between ${minimum.toString()} and 128 characters`,
  },
  setup: {
    title: 'Set up Andoriko',
    description: 'Create the account that owns this installation.',
    code: 'Setup code',
    codeHint: 'Shown at the end of the installation. Works once.',
    codeInvalid: 'Check the code: it has at least 20 letters and numbers',
    name: 'Name',
    nameInvalid: 'Enter your name, up to 80 characters',
    emailHint: 'Used to sign in. It can be from another service.',
    action: 'Create account and sign in',
  },
  signIn: {
    title: 'Sign in',
    action: 'Sign in',
  },
  signOut: {
    action: 'Sign out',
    failed: 'Could not sign out. Try again.',
  },
  requestErrors: {
    invalidCredentials: 'Incorrect email or password.',
    invalidSetupCode: 'Incorrect setup code.',
    tooManyAttempts: (minutes) => `Too many attempts. Try again in ${minutes.toString()} min.`,
    unknown: 'Could not complete the request. Try again.',
  },
  unavailable: {
    title: 'No response from the server',
    description: 'Could not open your session. Check your connection and try again.',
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
