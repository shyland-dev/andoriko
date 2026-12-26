import type { SendFailure } from '@andoriko/contracts';
import { formatReferences, parseMessageIds } from '@andoriko/core';
import * as z from 'zod';

import type { Person } from '../messages/read-message';
import { encodeBase64 } from './base64';
import {
  toMediaType,
  type CredentialProvider,
  type OutgoingMessage,
  type SendOutcome,
} from './send-provider';

const ENDPOINT = 'https://api.resend.com/emails';
const MAX_HEADER = 2_048;
const SEND_TIMEOUT = 120_000;
const READ_TIMEOUT = 15_000;
/** O `Message-ID` só existe depois que o Resend processa o envio. */
const ID_WAITS = [500, 2_000, 5_000];

const errorSchema = z.object({ name: z.string(), message: z.string().catch('') });
const sentSchema = z.object({ id: z.uuid() });
const emailSchema = z.object({ message_id: z.string() });

function toAddress({ name, address }: Person): string {
  const text = name.replace(/[\p{Cc}\s"<>\\]+/gu, ' ').trim();
  return text === '' ? address : `"${text}" <${address}>`;
}

/** Os anexos entram em pedaços no `Blob`, para não existirem inteiros como texto na memória. */
function toBody(message: OutgoingMessage): Blob {
  const { from, to, cc, bcc, subject, text, html, attachments, references } = message;
  const parent = references.at(-1);
  const fields = JSON.stringify({
    from: toAddress(from),
    to: to.map(toAddress),
    ...(cc.length > 0 && { cc: cc.map(toAddress) }),
    ...(bcc.length > 0 && { bcc: bcc.map(toAddress) }),
    subject,
    text,
    ...(html !== null && { html }),
    ...(parent !== undefined && {
      headers: {
        'In-Reply-To': `<${parent}>`,
        References: formatReferences(references, MAX_HEADER),
      },
    }),
  });
  const parts = [fields.slice(0, -1), ',"attachments":['];
  for (const [index, file] of attachments.entries()) {
    const described = JSON.stringify({
      filename: file.fileName,
      content_type: toMediaType(file.contentType),
      ...(file.isInline && file.contentId !== null && { content_id: file.contentId }),
    });
    parts.push(index === 0 ? '' : ',', described.slice(0, -1), ',"content":"');
    parts.push(...encodeBase64(new Uint8Array(file.content)), '"}');
  }
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

const failed = (failure: SendFailure): SendOutcome => ({ status: 'failed', failure });
const postponed = (failure: SendFailure): SendOutcome => ({ status: 'postponed', failure });

async function classify(response: Response): Promise<SendOutcome> {
  const body = errorSchema.safeParse(await response.json().catch(() => undefined));
  const { name, message } = body.success ? body.data : { name: '', message: '' };
  // Só o nome: a mensagem pode trazer endereços.
  console.warn(`O Resend não enviou: ${response.status.toString()} ${name}`);
  if (name === 'suspended_api_key') return failed('account_suspended');
  if (response.status === 401 || name === 'restricted_api_key') return failed('credential_refused');
  if (response.status === 403) {
    // O nome é o mesmo para os dois casos, e só o texto os separa.
    return failed(
      message.includes('testing emails') ? 'recipient_refused' : 'sender_not_configured',
    );
  }
  if (response.status === 413) return failed('too_large');
  if (response.status === 429) return postponed('limit_reached');
  if (response.status === 409 && name === 'invalid_idempotent_request')
    return { status: 'unknown' };
  // A chave de repetição impede a cópia mesmo que um destes tenha saído.
  if (response.status === 409 || response.status >= 500) return postponed('unavailable');
  return failed('rejected');
}

export function createResendProvider(apiKey: string): CredentialProvider {
  const authorization = { Authorization: `Bearer ${apiKey}` };

  /** Liga as respostas à conversa. Uma chave que só envia não lê, e então fica sem ele. */
  async function findRfcId(id: string): Promise<string | null> {
    for (const wait of ID_WAITS) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        const response = await fetch(`${ENDPOINT}/${id}`, {
          headers: authorization,
          signal: AbortSignal.timeout(READ_TIMEOUT),
        });
        if (response.status === 401 || response.status === 403) return null;
        const email = emailSchema.safeParse(await response.json());
        const rfcId = email.success ? parseMessageIds(email.data.message_id)[0] : undefined;
        if (rfcId !== undefined) return rfcId;
      } catch {
        // A mensagem já saiu: falhar aqui não pode mudar o resultado.
      }
    }
    return null;
  }

  return {
    async send(message) {
      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { ...authorization, 'Idempotency-Key': message.id },
          body: toBody(message),
          signal: AbortSignal.timeout(SEND_TIMEOUT),
        });
      } catch {
        // Pode ter saído, mas repetir com a mesma chave não envia outra cópia.
        console.warn('O Resend não respondeu');
        return postponed('unavailable');
      }
      if (!response.ok) return classify(response);
      const sent = sentSchema.safeParse(await response.json().catch(() => undefined));
      return { status: 'sent', rfcId: sent.success ? await findRfcId(sent.data.id) : null };
    },

    /** Um pedido vazio: com uma chave boa, o Resend reclama dos campos, e não da chave. */
    async check() {
      try {
        const response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { ...authorization, 'Content-Type': 'application/json' },
          body: '{}',
          signal: AbortSignal.timeout(READ_TIMEOUT),
        });
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) return 'credential_refused';
        return response.status === 400 || response.status === 422 ? 'ok' : 'unreachable';
      } catch {
        return 'unreachable';
      }
    },
  };
}
