import type { Message } from '@andoriko/contracts';

import { createMessage } from '../../testing/mail';
import { ptBr } from '../i18n/pt-br';
import { answerRecipients, canReplyAll, createAnswer } from './answer';

const OWN = new Set(['ana@example.com', 'vendas@example.com']);
const OUTGOING = { status: 'sent', sendAt: 0, failure: null, draftId: null } as const;

const person = (kind: Message['recipients'][number]['kind'], address: string, name = '') => ({
  kind,
  name,
  address,
  delivery: null,
});
const summary = (...parameters: Parameters<typeof answerRecipients>) =>
  answerRecipients(...parameters).map(({ kind, address }) => `${kind}:${address}`);

const create = (kind: Parameters<typeof createAnswer>[0], message: Message) =>
  createAnswer(kind, message, {
    addresses: ['ana@example.com', 'vendas@example.com'],
    own: OWN,
    texts: ptBr.compose.quote,
    locale: 'pt-BR',
  });

describe('answerRecipients', () => {
  const group = createMessage(1, {
    recipients: [
      person('to', 'Ana@Example.com'),
      person('to', 'caio@example.org'),
      person('cc', 'vendas@example.com'),
      person('cc', 'bia@example.org'),
      person('cc', 'davi@example.org'),
    ],
  });

  it('responder vai só para quem escreveu', () => {
    expect(summary('reply', group, OWN)).toEqual(['to:bia@example.org']);
  });

  it('responder a todos não inclui a própria pessoa nem repete ninguém', () => {
    expect(summary('replyAll', group, OWN)).toEqual([
      'to:bia@example.org',
      'to:caio@example.org',
      'cc:davi@example.org',
    ]);
    expect(canReplyAll(group, OWN)).toBe(true);
    expect(canReplyAll(createMessage(1), OWN)).toBe(false);
  });

  it('usa o endereço de resposta quando quem enviou pediu', () => {
    const message = createMessage(1, { recipients: [person('reply_to', 'lista@example.org')] });
    expect(summary('reply', message, OWN)).toEqual(['to:lista@example.org']);
  });

  it('responder ao que a pessoa enviou continua com quem recebeu, sem a cópia oculta', () => {
    const message = createMessage(1, {
      from: { name: 'Ana', address: 'ana@example.com' },
      outgoing: OUTGOING,
      recipients: [
        person('to', 'bia@example.org'),
        person('cc', 'caio@example.org'),
        person('bcc', 'oculta@example.org'),
      ],
    });
    expect(summary('reply', message, OWN)).toEqual(['to:bia@example.org']);
    expect(summary('replyAll', message, OWN)).toEqual([
      'to:bia@example.org',
      'cc:caio@example.org',
    ]);
  });

  it('quem escreveu para si mesmo ainda responde', () => {
    const message = createMessage(1, { from: { name: 'Ana', address: 'ana@example.com' } });
    expect(summary('replyAll', message, OWN)).toEqual(['to:ana@example.com']);
  });
});

describe('createAnswer', () => {
  it('responde pelo endereço que recebeu', () => {
    const message = createMessage(1, { recipients: [person('to', 'Vendas@example.com')] });
    expect(create('reply', message).from).toBe('vendas@example.com');
    expect(create('reply', createMessage(1, { recipients: [] })).from).toBe('ana@example.com');
  });

  it.each([
    ['reply', 'Viagem', 'Re: Viagem'],
    ['reply', 'RE: Viagem', 'RE: Viagem'],
    ['reply', 'Fwd: Viagem', 'Re: Fwd: Viagem'],
    ['reply', 'Receita', 'Re: Receita'],
    ['forward', 'Viagem', 'Fwd: Viagem'],
    ['forward', 'ENC: Viagem', 'ENC: Viagem'],
  ] as const)('%s de "%s" tem o assunto "%s"', (kind, subject, expected) => {
    expect(create(kind, createMessage(1, { subject })).subject).toBe(expected);
  });

  it('apresenta a citação em uma linha', () => {
    const { source } = create('reply', createMessage(1));
    expect(source).toMatchObject({ kind: 'reply', hasQuote: true, attachments: [] });
    expect(source?.heading).toMatch(/^Em .*2026.*, Bia <bia@example\.org> escreveu:$/);
  });

  it('ao encaminhar, leva os anexos e não revela a cópia oculta', () => {
    const file = { fileName: 'a', contentType: 'image/png', isRisky: false, size: 1 };
    const { recipients, source } = create(
      'forward',
      createMessage(1, {
        recipients: [person('to', 'ana@example.com'), person('bcc', 'oculta@example.org')],
        attachments: [
          { ...file, position: 0, contentId: 'x', isInline: true },
          { ...file, position: 1, contentId: null, isInline: true },
          { ...file, position: 2, contentId: 'y', isInline: false },
        ],
      }),
    );
    expect(recipients).toEqual([]);
    expect(source?.attachments).toEqual([1, 2]);
    expect(source?.heading.split('\n')[0]).toBe('---------- Mensagem encaminhada ----------');
    expect(source?.heading).toContain('\nPara: ana@example.com');
    expect(source?.heading).not.toContain('oculta');
  });
});
