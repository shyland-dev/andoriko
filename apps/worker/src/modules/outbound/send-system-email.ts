import { newId } from '../../ids';
import type { Env } from '../../env';
import { messageIdSchema } from '@andoriko/contracts';
import { openProvider } from './open-provider';
import { listSendingDomains } from './sending-domains.repository';

export interface SystemEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * E-mail do próprio Andoriko, fora das caixas. Sai pelo primeiro domínio que conseguir enviar.
 * Devolve `false` se com certeza não saiu.
 */
export async function sendSystemEmail(
  env: Env,
  { to, subject, text }: SystemEmail,
): Promise<boolean> {
  for (const { domain } of await listSendingDomains(env.DB)) {
    const from = { name: 'Andoriko', address: `no-reply@${domain}` };
    const provider = await openProvider(env, from.address);
    const { status } = await provider.send({
      id: messageIdSchema.parse(newId()),
      from,
      to: [{ name: '', address: to }],
      cc: [],
      bcc: [],
      subject,
      text,
      html: null,
      attachments: [],
      references: [],
    });
    // Sem resposta clara, pode ter saído: tentar por outro domínio poderia mandar dois.
    if (status === 'sent' || status === 'unknown') return true;
  }
  return false;
}
