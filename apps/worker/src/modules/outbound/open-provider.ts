import type { SendProviderSettings } from '@andoriko/contracts';

import { loadConfig } from '../../config';
import { seal, unseal } from '../../crypto/seal';
import type { Env } from '../../env';
import { createCloudflareProvider } from './cloudflare-provider';
import { createResendProvider } from './resend-provider';
import type { CredentialProvider, SendProvider } from './send-provider';
import { findProvider } from './sending-domains.repository';
import { createSesProvider } from './ses-provider';
import { createSmtpProvider } from './smtp-provider';

/** Amarra a credencial ao domínio: copiada para outra linha do banco, ela não abre. */
const contextOf = (domain: string) => `send-provider:${domain}`;

export function sealCredential(
  credential: string,
  encryptionKey: string,
  domain: string,
): Promise<string> {
  return seal(new TextEncoder().encode(credential), encryptionKey, contextOf(domain));
}

export function createCredentialProvider(
  settings: Exclude<SendProviderSettings, { kind: 'cloudflare' }>,
  credential: string,
  domain: string,
): CredentialProvider {
  switch (settings.kind) {
    case 'resend':
      return createResendProvider(credential);
    case 'ses':
      return createSesProvider(settings, credential, domain);
    case 'smtp':
      return createSmtpProvider(settings, credential);
  }
}

const REFUSED: SendProvider = {
  send: () => Promise.resolve({ status: 'failed', failure: 'credential_refused' }),
};

/** O provedor do domínio de quem envia. */
export async function openProvider(env: Env, sender: string): Promise<SendProvider> {
  const domain = sender.slice(sender.lastIndexOf('@') + 1).toLowerCase();
  const stored = await findProvider(env.DB, domain);
  if (stored === undefined || stored.settings.kind === 'cloudflare') {
    return createCloudflareProvider(env.EMAIL);
  }
  const { encryptionKey } = loadConfig(env);
  let credential: Uint8Array<ArrayBuffer>;
  try {
    credential = await unseal(stored.credential, encryptionKey, contextOf(domain));
  } catch {
    // A chave de criptografia mudou. Sair por outro provedor esconderia o problema.
    console.error('A credencial do provedor de envio não abre com a chave atual');
    return REFUSED;
  }
  return createCredentialProvider(stored.settings, new TextDecoder().decode(credential), domain);
}
