import type { SendFailure, SendProviderSettings } from '@andoriko/contracts';
import * as z from 'zod';

import { signAwsRequest } from './aws-signature';
import { buildMime } from './build-mime';
import type { CredentialProvider, OutgoingMessage, SendOutcome } from './send-provider';

export type SesSettings = Omit<Extract<SendProviderSettings, { kind: 'ses' }>, 'kind'>;

const SEND_TIMEOUT = 120_000;
/** Há uma pessoa esperando na tela. */
const CHECK_TIMEOUT = 15_000;
/** Múltiplo de 3: só o último pedaço leva preenchimento. */
const CHUNK = 48 * 1024;

const encoder = new TextEncoder();
const errorSchema = z.object({ message: z.string().catch('') });
const sentSchema = z.object({ MessageId: z.string().regex(/^[\w-]+$/) });

const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1);

/** A mensagem só tem ASCII, então cada caractere é um byte. */
function* encodeChunks(chunks: Iterable<string>): Generator<string> {
  let pending = '';
  for (const chunk of chunks) {
    pending += chunk;
    while (pending.length >= CHUNK) {
      yield btoa(pending.slice(0, CHUNK));
      pending = pending.slice(CHUNK);
    }
  }
  if (pending !== '') yield btoa(pending);
}

/**
 * O pedido leva a mensagem pronta, a mesma do SMTP. Os destinatários vão à parte, e a cópia oculta
 * só aparece ali.
 */
function* toBody(message: OutgoingMessage, date: Date): Generator<Uint8Array> {
  const { id, from, to, cc, bcc } = message;
  const addressesOf = (people: typeof to) => people.map(({ address }) => address);
  const fields = JSON.stringify({
    FromEmailAddress: from.address,
    Destination: {
      ToAddresses: addressesOf(to),
      CcAddresses: addressesOf(cc),
      BccAddresses: addressesOf(bcc),
    },
  });
  yield encoder.encode(`${fields.slice(0, -1)},"Content":{"Raw":{"Data":"`);
  // O SES troca o `Message-ID` pelo dele.
  const mime = buildMime(message, { rfcId: `${id}@${domainOf(from.address)}`, date });
  for (const chunk of encodeChunks(mime)) yield encoder.encode(chunk);
  yield encoder.encode('"}}}');
}

const toStream = (chunks: Iterator<Uint8Array>) =>
  new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
  });

async function measure(chunks: Iterable<Uint8Array>) {
  const digest = new crypto.DigestStream('SHA-256');
  const writer = digest.getWriter();
  let length = 0;
  for (const chunk of chunks) {
    length += chunk.length;
    await writer.write(chunk);
  }
  await writer.close();
  return { length, bodyHash: await digest.digest };
}

/** O nome pode vir com um endereço depois de `:`. */
const errorNameOf = (response: Response) =>
  response.headers.get('x-amzn-errortype')?.split(':')[0] ?? '';

const LIMITS = ['LimitExceededException', 'ThrottlingException', 'TooManyRequestsException'];

const failed = (failure: SendFailure): SendOutcome => ({ status: 'failed', failure });
const postponed = (failure: SendFailure): SendOutcome => ({ status: 'postponed', failure });

async function classify(response: Response, sender: string): Promise<SendOutcome> {
  const { status } = response;
  const name = errorNameOf(response);
  const body = errorSchema.safeParse(await response.json().catch(() => undefined));
  const text = body.success ? body.data.message.toLowerCase() : '';
  // Só o nome: a mensagem pode trazer endereços.
  console.warn(`O Amazon SES não enviou: ${status.toString()} ${name}`);
  if (status === 401 || status === 403) return failed('credential_refused');
  if (status === 429 || LIMITS.includes(name)) return postponed('limit_reached');
  if (status === 413) return failed('too_large');
  if (status === 503) return postponed('unavailable');
  // O SES não tem chave de repetição: enviar de novo poderia mandar duas.
  if (status >= 500 || status === 408) return { status: 'unknown' };
  if (name === 'AccountSuspendedException' || name === 'SendingPausedException') {
    return failed('account_suspended');
  }
  if (name === 'MailFromDomainNotVerifiedException') return failed('sender_not_configured');
  if (name === 'MessageRejected' && text.includes('not verified')) {
    // O texto lista quem falta. Em uma conta de teste, o destinatário também precisa.
    const missing = text.split(/[\s,:;<>]+/);
    return failed(missing.includes(sender) ? 'sender_not_configured' : 'recipient_refused');
  }
  return failed('rejected');
}

export function createSesProvider(
  { region, accessKeyId }: SesSettings,
  secretKey: string,
  domain: string,
): CredentialProvider {
  const url = new URL(`https://email.${region}.amazonaws.com/v2/email/outbound-emails`);
  const key = { accessKeyId, secretKey, region, service: 'ses' };
  const idDomain = region === 'us-east-1' ? 'email.amazonses.com' : `${region}.amazonses.com`;

  async function post(body: BodyInit, bodyHash: ArrayBuffer, timeout: number): Promise<Response> {
    const headers = { 'content-type': 'application/json' };
    const request = { method: 'POST', url, headers, bodyHash };
    return fetch(url, {
      method: request.method,
      headers: await signAwsRequest(key, request, new Date()),
      body,
      signal: AbortSignal.timeout(timeout),
    });
  }

  return {
    /** O corpo é gerado duas vezes, para assinar e para enviar, e nunca fica inteiro na memória. */
    async send(message) {
      const date = new Date();
      const { length, bodyHash } = await measure(toBody(message, date));
      const progress = { mayHaveLeft: false };
      function* track(): Generator<Uint8Array> {
        let left = length;
        for (const chunk of toBody(message, date)) {
          left -= chunk.length;
          // Antes do último pedaço, o SES não tem um pedido completo para aceitar.
          if (left === 0) progress.mayHaveLeft = true;
          yield chunk;
        }
      }
      let response: Response;
      try {
        const body = toStream(track()).pipeThrough(new FixedLengthStream(length));
        response = await post(body, bodyHash, SEND_TIMEOUT);
      } catch {
        console.warn('O Amazon SES não respondeu');
        return progress.mayHaveLeft ? { status: 'unknown' } : postponed('unavailable');
      }
      if (!response.ok) return classify(response, message.from.address.toLowerCase());
      const sent = sentSchema.safeParse(await response.json().catch(() => undefined));
      return { status: 'sent', rfcId: sent.success ? `${sent.data.MessageId}@${idDomain}` : null };
    },

    /**
     * Uma mensagem vazia e sem destinatário: com uma chave boa, o SES reclama dela, e não da chave.
     * O remetente vai porque a permissão da chave pode ser só para este domínio.
     */
    async check() {
      try {
        const body = JSON.stringify({
          FromEmailAddress: `no-reply@${domain}`,
          Content: { Raw: { Data: '' } },
        });
        const bodyHash = await crypto.subtle.digest('SHA-256', encoder.encode(body));
        const response = await post(body, bodyHash, CHECK_TIMEOUT);
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) return 'credential_refused';
        const isLimited = LIMITS.includes(errorNameOf(response));
        return response.status === 400 && !isLimited ? 'ok' : 'unreachable';
      } catch {
        return 'unreachable';
      }
    },
  };
}
