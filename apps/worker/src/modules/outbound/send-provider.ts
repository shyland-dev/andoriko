import type { MessageId, SendFailure } from '@andoriko/contracts';

import type { Person } from '../messages/read-message';

export interface OutgoingAttachment {
  fileName: string;
  contentType: string;
  /** Com ele e `isInline`, o HTML mostra a imagem no corpo. */
  contentId: string | null;
  isInline: boolean;
  content: ArrayBuffer;
}

export interface OutgoingMessage {
  id: MessageId;
  from: Person;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  text: string;
  /** Vazio quando a mensagem só tem texto. */
  html: string | null;
  attachments: OutgoingAttachment[];
  /** `Message-ID` das mensagens anteriores. A última é a que está sendo respondida. */
  references: string[];
}

export type SendOutcome =
  /** O `Message-ID` que o destinatário vai ver. Vazio se o provedor não informar. */
  | { status: 'sent'; rfcId: string | null }
  /** Certamente não saiu, e pode dar certo mais tarde. */
  | { status: 'postponed'; failure: SendFailure }
  | { status: 'failed'; failure: SendFailure }
  /** Sem resposta clara: pode ter saído. */
  | { status: 'unknown' };

const MEDIA_TYPE = /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/;

/** O tipo veio de quem enviou a original, e um inválido faria a mensagem inteira ser recusada. */
export const toMediaType = (contentType: string) =>
  MEDIA_TYPE.test(contentType) ? contentType : 'application/octet-stream';

/** Quem entrega a mensagem. `send` classifica qualquer erro, em vez de lançar. */
export interface SendProvider {
  send(message: OutgoingMessage): Promise<SendOutcome>;
}

export type ProviderCheck = 'ok' | 'credential_refused' | 'unreachable';

/** Provedor com chave ou senha, conferida antes de ser guardada. */
export interface CredentialProvider extends SendProvider {
  /** Não envia nada. */
  check(): Promise<ProviderCheck>;
}
