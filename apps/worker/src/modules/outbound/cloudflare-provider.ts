import type { SendFailure } from '@andoriko/contracts';
import { parseMessageIds } from '@andoriko/core';

import type { Person } from '../messages/read-message';
import type { SendOutcome, SendProvider } from './send-provider';

const POSTPONED: Record<string, SendFailure> = {
  E_RATE_LIMIT_EXCEEDED: 'limit_reached',
  E_DAILY_LIMIT_EXCEEDED: 'limit_reached',
  E_EMAIL_SENDING_NOT_READY: 'sender_not_configured',
  E_INTERNAL_SERVER_ERROR: 'unavailable',
};

const FAILED: Record<string, SendFailure> = {
  E_SENDER_NOT_VERIFIED: 'sender_not_configured',
  E_SENDER_DOMAIN_NOT_AVAILABLE: 'sender_not_configured',
  E_SENDER_DOMAIN_NOT_CONFIGURED: 'sender_not_configured',
  E_RECIPIENT_NOT_ALLOWED: 'recipient_refused',
  E_RECIPIENT_PLAN_RESTRICTED: 'recipient_refused',
  E_RECIPIENT_SUPPRESSED: 'recipient_refused',
  E_DELIVERY_FAILED: 'recipient_refused',
  E_CONTENT_TOO_LARGE: 'too_large',
  E_ACCOUNT_SUSPENDED: 'account_suspended',
};

function classify(error: unknown): SendOutcome {
  const code = error instanceof Error && 'code' in error ? String(error.code) : '';
  // Só o código: a mensagem do erro pode trazer endereços.
  console.warn('O Cloudflare não enviou:', code || (error instanceof Error ? error.name : 'erro'));
  const postponed = POSTPONED[code];
  if (postponed !== undefined) return { status: 'postponed', failure: postponed };
  // Um `TypeError` sem código é um campo malformado, recusado antes de sair.
  if (code.startsWith('E_') || error instanceof TypeError) {
    return { status: 'failed', failure: FAILED[code] ?? 'rejected' };
  }
  return { status: 'unknown' };
}

const toAddress = ({ name, address }: Person) => (name === '' ? address : { name, email: address });

export function createCloudflareProvider(binding: SendEmail): SendProvider {
  return {
    async send({ from, to, cc, bcc, subject, text, html }) {
      try {
        const { messageId } = await binding.send({
          from: toAddress(from),
          to: to.map(toAddress),
          ...(cc.length > 0 && { cc: cc.map(toAddress) }),
          ...(bcc.length > 0 && { bcc: bcc.map(toAddress) }),
          subject,
          text,
          ...(html !== null && { html }),
        });
        return { status: 'sent', rfcId: parseMessageIds(messageId)[0] ?? null };
      } catch (error) {
        return classify(error);
      }
    },
  };
}
