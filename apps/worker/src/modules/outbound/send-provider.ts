import type { SendFailure } from '@andoriko/contracts';

import type { Person } from '../messages/read-message';

export interface OutgoingMessage {
  from: Person;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  text: string;
  /** Vazio quando a mensagem só tem texto. */
  html: string | null;
}

export type SendOutcome =
  /** O `Message-ID` que o destinatário vai ver. Vazio se o provedor não informar. */
  | { status: 'sent'; rfcId: string | null }
  /** Certamente não saiu, e pode dar certo mais tarde. */
  | { status: 'postponed'; failure: SendFailure }
  | { status: 'failed'; failure: SendFailure }
  /** Sem resposta clara: pode ter saído. */
  | { status: 'unknown' };

/** Quem entrega a mensagem. `send` classifica qualquer erro, em vez de lançar. */
export interface SendProvider {
  send(message: OutgoingMessage): Promise<SendOutcome>;
}
