import { connect } from 'cloudflare:sockets';
import type { SendFailure, SendProviderSettings } from '@andoriko/contracts';

import { buildMime } from './build-mime';
import type { CredentialProvider, OutgoingMessage, SendOutcome } from './send-provider';
import { SmtpConnection, type SmtpReply, type SmtpSocket } from './smtp-connection';

export type SmtpSettings = Omit<Extract<SendProviderSettings, { kind: 'smtp' }>, 'kind'>;

export type OpenSocket = (
  settings: Pick<SmtpSettings, 'host' | 'port'>,
  secureTransport: 'on' | 'starttls',
) => SmtpSocket;

const PATIENCE = 30_000;
/** Há uma pessoa esperando na tela. */
const CHECK_PATIENCE = 10_000;
/** Alguns servidores verificam a mensagem inteira antes de responder. */
const DELIVERY_PATIENCE = 5 * 60_000;
/** Junta os pedaços pequenos em uma gravação só. */
const WRITE_SIZE = 64 * 1024;

const openSocket: OpenSocket = ({ host, port }, secureTransport) =>
  connect({ hostname: host, port }, { secureTransport, allowHalfOpen: false });

/** O servidor respondeu que não. A mensagem certamente não saiu. */
class SmtpRefusal extends Error {
  readonly code: number;
  readonly failure: SendFailure;

  constructor(code: number, failure: SendFailure) {
    super(`O servidor SMTP respondeu ${code.toString()}`);
    this.code = code;
    this.failure = failure;
  }
}

/** Os códigos que começam com 4 são passageiros. */
const isTemporary = (code: number) => code >= 400 && code < 500;
/** 552: passa do limite do servidor. */
const TOO_LARGE = 552;

function expect(reply: SmtpReply, code: number, failure: SendFailure): SmtpReply {
  if (Math.floor(reply.code / 100) === Math.floor(code / 100)) return reply;
  throw new SmtpRefusal(reply.code, reply.code === TOO_LARGE ? 'too_large' : failure);
}

const encodeText = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

async function greet(connection: SmtpConnection, domain: string): Promise<string[]> {
  const { lines } = expect(await connection.ask(`EHLO ${domain}`), 250, 'unavailable');
  return lines.map((line) => line.toUpperCase());
}

async function signIn(
  connection: SmtpConnection,
  features: string[],
  { username }: SmtpSettings,
  password: string,
): Promise<void> {
  const methods = features.find((line) => line.startsWith('AUTH'))?.split(/[ =]/) ?? [];
  if (!methods.includes('PLAIN') && methods.includes('LOGIN')) {
    expect(await connection.ask('AUTH LOGIN'), 334, 'credential_refused');
    expect(await connection.ask(encodeText(username)), 334, 'credential_refused');
    expect(await connection.ask(encodeText(password)), 235, 'credential_refused');
    return;
  }
  const answer = encodeText(`\0${username}\0${password}`);
  expect(await connection.ask(`AUTH PLAIN ${answer}`), 235, 'credential_refused');
}

function* joinChunks(chunks: Iterable<string>): Generator<string> {
  let pending = '';
  for (const chunk of chunks) {
    pending += chunk;
    if (pending.length < WRITE_SIZE) continue;
    yield pending;
    pending = '';
  }
  yield pending;
}

export function createSmtpProvider(
  settings: SmtpSettings,
  password: string,
  open: OpenSocket = openSocket,
): CredentialProvider {
  /** Entra no servidor, sempre com TLS, e fecha a conexão no fim. */
  async function withSession<T>(
    domain: string,
    patience: number,
    action: (connection: SmtpConnection) => Promise<T>,
  ): Promise<T> {
    const isSecure = settings.port === 465;
    const socket = open(settings, isSecure ? 'on' : 'starttls');
    let connection = new SmtpConnection(socket, patience);
    try {
      expect(await connection.read(), 220, 'unavailable');
      let features = await greet(connection, domain);
      if (!isSecure) {
        // Sem TLS, a senha passaria aberta pela rede.
        expect(await connection.ask('STARTTLS'), 220, 'unavailable');
        connection = connection.secure();
        features = await greet(connection, domain);
      }
      await signIn(connection, features, settings, password);
      return await action(connection);
    } finally {
      await connection.close();
    }
  }

  function classify(error: unknown): SendOutcome {
    if (!(error instanceof SmtpRefusal)) {
      // O texto do servidor pode trazer endereços e fica fora do log.
      console.warn('O servidor SMTP não respondeu');
      return { status: 'postponed', failure: 'unavailable' };
    }
    console.warn(`O servidor SMTP não enviou: ${error.code.toString()} ${error.failure}`);
    return isTemporary(error.code)
      ? { status: 'postponed', failure: 'unavailable' }
      : { status: 'failed', failure: error.failure };
  }

  return {
    async send(message: OutgoingMessage) {
      const { id, from, to, cc, bcc } = message;
      const domain = from.address.slice(from.address.lastIndexOf('@') + 1);
      const rfcId = `${id}@${domain}`;
      const progress = { mayHaveLeft: false };
      try {
        await withSession(domain, PATIENCE, async (connection) => {
          const sender = await connection.ask(`MAIL FROM:<${from.address}>`);
          expect(sender, 250, 'sender_not_configured');
          // Um recusado cancela tudo: entregar só a uma parte pareceria um envio completo.
          for (const address of new Set([...to, ...cc, ...bcc].map((person) => person.address))) {
            expect(await connection.ask(`RCPT TO:<${address}>`), 250, 'recipient_refused');
          }
          expect(await connection.ask('DATA'), 354, 'rejected');
          for (const chunk of joinChunks(buildMime(message, { rfcId, date: new Date() }))) {
            await connection.write(chunk);
          }
          // Daqui até a resposta, o servidor pode ter aceitado sem a gente saber.
          progress.mayHaveLeft = true;
          await connection.write('\r\n.\r\n');
          const reply = await connection.read(DELIVERY_PATIENCE);
          progress.mayHaveLeft = false;
          expect(reply, 250, 'rejected');
          // A mensagem já foi aceita, e a despedida não muda isso.
          await connection.ask('QUIT').catch(() => undefined);
        });
        return { status: 'sent', rfcId };
      } catch (error) {
        return progress.mayHaveLeft ? { status: 'unknown' } : classify(error);
      }
    },

    async check() {
      try {
        await withSession(settings.host, CHECK_PATIENCE, (connection) =>
          connection.ask('QUIT').catch(() => null),
        );
        return 'ok';
      } catch (error) {
        const isRefused =
          error instanceof SmtpRefusal &&
          error.failure === 'credential_refused' &&
          !isTemporary(error.code);
        return isRefused ? 'credential_refused' : 'unreachable';
      }
    },
  };
}
