import type { SendProviderKind } from '@andoriko/contracts';

/** Nomes próprios: iguais em todos os idiomas. */
export const PROVIDER_NAMES: Record<SendProviderKind, string> = {
  cloudflare: 'Cloudflare',
  resend: 'Resend',
  ses: 'Amazon SES',
  smtp: 'SMTP',
};
