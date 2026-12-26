import {
  apiErrorSchema,
  draftAttachmentListSchema,
  draftAttachmentSchema,
  draftListSchema,
  draftSaveResultSchema,
  draftSchema,
  draftSendResultSchema,
  FILE_NAME_HEADER,
  MAX_ATTACHMENTS_SIZE,
  MAX_DRAFTS,
  threadSchema,
  type DraftAttachmentId,
  type DraftContent,
  type WrittenBody,
} from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  call,
  cookieOf,
  errorCode,
  ORIGIN,
  OWNER,
  resetDatabase,
  SETUP,
  signIn,
} from '../../../test/api';
import { newId } from '../../ids';
import worker from '../../index';
import { UNDO_DELAY } from '../outbound/outbound.service';

const say = (...lines: string[]): WrittenBody =>
  lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));

const CONTENT: DraftContent = {
  from: 'contato@example.com',
  recipients: [
    { kind: 'to', name: 'Bia', address: 'bia@example.org' },
    { kind: 'bcc', name: '', address: 'incompleto' },
  ],
  subject: 'Orçamento',
  body: say('Segue o', 'valor.'),
  source: null,
  hasSignature: true,
};

let cookie: string;
let id: string;

const save = (revision: number, content: Partial<DraftContent> = {}, as = cookie, draft = id) =>
  call('PUT', `/api/drafts/${draft}`, {
    cookie: as,
    body: { revision, content: { ...CONTENT, ...content } },
  });

async function saved(response: Promise<Response>): Promise<number> {
  const result = await response;
  expect(result.status).toBe(200);
  return draftSaveResultSchema.parse(await result.json()).revision;
}

async function read() {
  const response = await call('GET', `/api/drafts/${id}`, { cookie });
  expect(response.status).toBe(200);
  return draftSchema.parse(await response.json());
}

async function list(as = cookie) {
  const response = await call('GET', '/api/drafts', { cookie: as });
  return draftListSchema.parse(await response.json()).drafts;
}

const upload = (
  content: Uint8Array<ArrayBuffer>,
  headers: Record<string, string> = {},
  as = cookie,
  file = newId(),
) =>
  exports.default.fetch(`${ORIGIN}/api/drafts/${id}/attachments/${file}`, {
    method: 'PUT',
    headers: { Origin: ORIGIN, Cookie: as, [FILE_NAME_HEADER]: 'a.pdf', ...headers },
    body: content,
  });

/** Uma imagem no corpo. */
async function uploadImage(content: Uint8Array<ArrayBuffer>): Promise<string> {
  const response = await upload(
    content,
    { 'Content-Type': 'image/png' },
    cookie,
    `${newId()}?inline=true`,
  );
  return draftAttachmentSchema.parse(await response.json()).id;
}

const picture = (attachmentId: string, alt = ''): WrittenBody => [
  {
    type: 'paragraph',
    content: [
      {
        type: 'image',
        attrs: { attachmentId: attachmentId as DraftAttachmentId, alt, width: 320 },
      },
    ],
  },
];

const copy = (from: string, to = id, as = cookie) =>
  call('POST', `/api/drafts/${to}/attachments`, { cookie: as, body: { from } });

const files = async () => (await env.RAW.list({ prefix: `drafts/${id}/` })).objects.length;

/** Outra pessoa, com a mesma senha. */
async function addPerson(): Promise<string> {
  await env.DB.prepare(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     SELECT ?, 'Rui', 'rui@example.com', password_hash, 0 FROM users`,
  )
    .bind(newId())
    .run();
  return cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  id = newId();
});

describe('salvar', () => {
  it('cria, salva de novo, lista e lê', async () => {
    expect(await saved(save(0))).toBe(1);
    expect(await saved(save(1, { subject: 'Outro' }))).toBe(2);
    expect(await read()).toMatchObject({
      id,
      revision: 2,
      content: { ...CONTENT, subject: 'Outro' },
      attachments: [],
    });
    expect(await list()).toEqual([
      {
        id,
        people: ['Bia', 'incompleto'],
        subject: 'Outro',
        snippet: 'Segue o valor.',
        updatedAt: expect.any(Number) as number,
        hasAttachments: false,
      },
    ]);
  });

  it('duas abas não se sobrescrevem em silêncio', async () => {
    await save(0);
    expect(await saved(save(1, { body: say('primeira aba') }))).toBe(2);
    const response = await save(1, { body: say('segunda aba') });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('draft_changed');
    expect((await read()).content.body).toEqual(say('primeira aba'));
  });

  it('ao mesmo tempo, só uma gravação vale', async () => {
    await save(0);
    const responses = await Promise.all(
      ['a', 'b', 'c'].map((text) => save(1, { body: say(text) })),
    );
    expect(responses.map(({ status }) => status).toSorted()).toEqual([200, 409, 409]);
    expect((await read()).revision).toBe(2);
  });

  it('repetir uma gravação sem resposta dá o mesmo resultado', async () => {
    expect(await saved(save(0))).toBe(1);
    expect(await saved(save(0))).toBe(1);
    expect(await saved(save(1, { body: say('novo') }))).toBe(2);
    expect(await saved(save(1, { body: say('novo') }))).toBe(2);
    expect(await list()).toHaveLength(1);
  });

  it('não recria um rascunho apagado em outra aba', async () => {
    await save(0);
    await call('DELETE', `/api/drafts/${id}`, { cookie });
    expect((await save(1)).status).toBe(404);
    expect(await list()).toEqual([]);
  });

  it.each([
    ['quebra de linha no assunto', { subject: 'a\r\nBcc: x@example.org' }],
    ['quebra de linha no nome', { recipients: [{ kind: 'to', name: 'a\nb', address: 'a@b.co' }] }],
    ['texto grande demais', { body: say('a'.repeat(500_001)) }],
    [
      'elemento fora da lista',
      { body: [{ type: 'script', content: [] }] as unknown as WrittenBody },
    ],
    [
      'link perigoso',
      {
        body: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'a',
                marks: [{ type: 'link', attrs: { href: 'javascript:1' } }],
              },
            ],
          },
        ],
      },
    ],
  ] as [string, Partial<DraftContent>][])('recusa %s', async (_, content) => {
    expect((await save(0, content)).status).toBe(400);
  });

  it('para no limite de rascunhos', async () => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO drafts (id, user_id, from_address, recipients, subject, text, updated_at)
       SELECT 'r' || i, (SELECT id FROM users), '', '[]', '', '', 0 FROM n`,
    )
      .bind(MAX_DRAFTS)
      .run();
    expect(await errorCode(await save(0))).toBe('too_many_drafts');
  });
});

describe('anexos', () => {
  it('guarda, mostra, remove e apaga junto com o rascunho', async () => {
    await save(0);
    const response = await upload(new Uint8Array([1, 2, 3]), {
      [FILE_NAME_HEADER]: encodeURIComponent('orçamento\r\n.pdf'),
      'Content-Type': 'Application/PDF; x=1',
    });
    expect(response.status).toBe(201);
    const first = draftAttachmentSchema.parse(await response.json());
    expect(first).toMatchObject({
      fileName: 'orçamento.pdf',
      contentType: 'application/pdf',
      size: 3,
    });
    await upload(new Uint8Array([4]), { 'Content-Type': 'errado' });
    const { attachments } = await read();
    expect(attachments.map(({ contentType }) => contentType)).toEqual([
      'application/pdf',
      'application/octet-stream',
    ]);
    expect((await list())[0]?.hasAttachments).toBe(true);

    const path = `/api/drafts/${id}/attachments/${first.id}`;
    expect((await call('DELETE', path, { cookie })).status).toBe(204);
    expect((await call('DELETE', path, { cookie })).status).toBe(404);
    expect(await files()).toBe(1);

    expect((await call('DELETE', `/api/drafts/${id}`, { cookie })).status).toBe(204);
    expect(await files()).toBe(0);
  });

  it('o limite soma os arquivos, mesmo enviados ao mesmo tempo', async () => {
    await save(0);
    const half = new Uint8Array(MAX_ATTACHMENTS_SIZE / 2);
    const responses = await Promise.all([upload(half), upload(half), upload(new Uint8Array(1))]);
    const statuses = responses.map(({ status }) => status);
    expect(statuses).toContain(413);
    const { attachments } = await read();
    expect(attachments).toHaveLength(2);
    expect(await files()).toBe(2);
  });

  it('recusa um arquivo maior que o limite e um nome inválido', async () => {
    await save(0);
    const response = await upload(new Uint8Array(MAX_ATTACHMENTS_SIZE + 1));
    expect(await errorCode(response)).toBe('attachments_too_large');
    expect((await upload(new Uint8Array(1), { [FILE_NAME_HEADER]: '%E0%A4%A' })).status).toBe(400);
    expect(await files()).toBe(0);
  });
});

describe('imagens e cópias', () => {
  it('repetir um envio sem resposta não duplica o anexo', async () => {
    await save(0);
    const file = newId();
    await upload(new Uint8Array([1]), {}, cookie, file);
    const again = await upload(new Uint8Array([1]), {}, cookie, file);
    expect(again.status).toBe(201);
    expect((await read()).attachments).toHaveLength(1);
  });

  it('mostra a imagem do corpo, sem contar como anexo na lista', async () => {
    await save(0);
    const image = await uploadImage(new Uint8Array([7]));
    expect((await read()).attachments).toMatchObject([{ id: image, isInline: true }]);
    expect((await list())[0]?.hasAttachments).toBe(false);
    const response = await call('GET', `/api/drafts/${id}/attachments/${image}`, { cookie });
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([7]));
  });

  it('um arquivo que não é imagem segura nunca abre como página', async () => {
    await save(0);
    const file = newId();
    await upload(new Uint8Array([1]), { 'Content-Type': 'text/html' }, cookie, file);
    const response = await call('GET', `/api/drafts/${id}/attachments/${file}`, { cookie });
    await response.arrayBuffer();
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(response.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('separar um rascunho leva os anexos, com os mesmos ids', async () => {
    await save(0);
    const image = await uploadImage(new Uint8Array([7]));
    const other = newId();
    await save(0, { body: picture(image) }, cookie, other);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { attachments } = draftAttachmentListSchema.parse(await (await copy(id, other)).json());
      expect(attachments).toMatchObject([{ id: image, isInline: true }]);
    }
    await call('DELETE', `/api/drafts/${id}`, { cookie });
    const response = await call('GET', `/api/drafts/${other}/attachments/${image}`, { cookie });
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([7]));
  });

  it('remover em um rascunho não remove na cópia', async () => {
    await save(0);
    const image = await uploadImage(new Uint8Array([7]));
    const other = newId();
    await save(0, {}, cookie, other);
    await copy(id, other);
    await call('DELETE', `/api/drafts/${other}/attachments/${image}`, { cookie });
    expect((await read()).attachments).toHaveLength(1);
  });
});

describe('enviar', () => {
  const RECIPIENTS: DraftContent['recipients'] = [
    { kind: 'cc', name: '', address: 'BIA@example.org' },
    { kind: 'to', name: 'Bia', address: ' bia@example.org' },
    { kind: 'bcc', name: '', address: 'oculta@example.org' },
  ];

  const send = (revision = 1, as = cookie) =>
    call('POST', `/api/drafts/${id}/send`, { cookie: as, body: { revision } });

  async function sent(response: Promise<Response>): Promise<string> {
    const result = await response;
    expect(result.status).toBe(202);
    return draftSendResultSchema.parse(await result.json()).messageId;
  }

  it('avisa antes de enviar a quem devolveu ou reclamou, e envia se a pessoa insistir', async () => {
    await env.DB.prepare(
      `INSERT INTO suppressed_addresses VALUES ('oculta@example.org', 'complained', 0),
         ('outra@example.org', 'bounced', 0)`,
    ).run();
    const recipients = RECIPIENTS.map((person) => ({
      ...person,
      address: person.address.replace('oculta', 'Oculta'),
    }));
    await save(1, { recipients });
    const response = await send(2);
    expect(response.status).toBe(409);
    expect(apiErrorSchema.parse(await response.json()).error).toMatchObject({
      code: 'recipients_suppressed',
      suppressed: [{ address: 'oculta@example.org', reason: 'complained' }],
    });
    expect(await list()).toHaveLength(1);

    const body = { revision: 2, ignoreSuppressed: true };
    await sent(call('POST', `/api/drafts/${id}/send`, { cookie, body }));
  });

  it('agendada, guarda o rascunho, e cancelar o devolve', async () => {
    const sendAt = Date.now() + 60 * 60 * 1_000;
    const path = `/api/drafts/${id}/send`;
    const past = await call('POST', path, { cookie, body: { revision: 1, sendAt: 1 } });
    expect(await errorCode(past)).toBe('invalid_send_time');
    const messageId = await sent(call('POST', path, { cookie, body: { revision: 1, sendAt } }));

    const thread = await call('GET', `/api/threads/${messageId}`, { cookie });
    expect(threadSchema.parse(await thread.json()).messages[0]?.outgoing).toEqual({
      status: 'scheduled',
      sendAt,
      failure: null,
      draftId: id,
    });
    expect((await call('DELETE', `/api/outbox/${messageId}`, { cookie })).status).toBe(204);
    expect((await call('GET', `/api/drafts/${id}`, { cookie })).status).toBe(200);
  });

  /** Entrega o aviso da fila depois do prazo de desfazer. Devolve o que o provedor recebeu. */
  async function deliver(messageId: string) {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + UNDO_DELAY);
    const email = vi.fn((message: unknown) =>
      Promise.resolve({ messageId: '<id@example.com>', message }),
    );
    const job = { id: 'aviso', timestamp: new Date(), attempts: 1, body: { messageId } };
    const messages = [{ ...job, ack: vi.fn(), retry: vi.fn() }];
    const batch = { queue: 'teste-outbound', messages } as unknown as MessageBatch;
    await worker.queue(batch, { ...env, EMAIL: { send: email } });
    return email;
  }

  beforeEach(async () => {
    const mailbox = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'C', 0)").bind(
        mailbox,
      ),
      env.DB.prepare(
        'INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users',
      ).bind(mailbox),
      env.DB.prepare("INSERT INTO addresses VALUES ('contato@example.com', ?)").bind(mailbox),
    ]);
    await save(0, { recipients: RECIPIENTS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sai com HTML e texto, uma vez por endereço, e o rascunho some', async () => {
    const messageId = await sent(send());
    expect(await list()).toEqual([]);
    expect((await save(1)).status).toBe(404);
    const email = await deliver(messageId);
    expect(email).toHaveBeenCalledExactlyOnceWith({
      from: { name: 'Ana', email: 'contato@example.com' },
      to: [{ name: 'Bia', email: 'bia@example.org' }],
      bcc: ['oculta@example.org'],
      subject: 'Orçamento',
      text: 'Segue o\nvalor.',
      html: '<div>Segue o</div><div>valor.</div>',
    });
    expect(await env.DB.prepare('SELECT count(*) AS n FROM drafts').first('n')).toBe(0);
    const body = await call('GET', `/api/messages/${messageId}/body`, { cookie });
    expect(await body.json()).toMatchObject({ html: '<div>Segue o</div><div>valor.</div>' });
  });

  it('leva a assinatura que a pessoa tem na caixa do remetente', async () => {
    const other = newId();
    await env.DB.batch([
      env.DB.prepare('UPDATE mailbox_members SET signature = ?').bind(
        JSON.stringify(say('Ana <3', 'Vendas')),
      ),
      env.DB.prepare("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'D', 0)").bind(other),
      env.DB.prepare(
        'INSERT INTO mailbox_members (mailbox_id, user_id, signature) SELECT ?, id, ? FROM users',
      ).bind(other, JSON.stringify(say('Outra'))),
      env.DB.prepare("INSERT INTO addresses VALUES ('outra@example.com', ?)").bind(other),
    ]);
    const email = await deliver(await sent(send()));
    expect(email).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        text: 'Segue o\nvalor.\n\n-- \nAna <3\nVendas',
        html: '<div>Segue o</div><div>valor.</div><br><div><div>Ana &lt;3</div><div>Vendas</div></div>',
      }),
    );
  });

  it('sem a assinatura quando a pessoa a tirou da mensagem', async () => {
    await env.DB.prepare('UPDATE mailbox_members SET signature = ?')
      .bind(JSON.stringify(say('Ana')))
      .run();
    await save(1, { recipients: RECIPIENTS, hasSignature: false });
    expect(await read()).toMatchObject({ content: { hasSignature: false } });
    const response = await call('POST', `/api/drafts/${id}/send`, {
      cookie,
      body: { revision: 2 },
    });
    const email = await deliver(await sent(Promise.resolve(response)));
    expect(email).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: 'Segue o\nvalor.' }),
    );
  });

  it('desfazer devolve o rascunho inteiro, que pode sair de novo', async () => {
    const messageId = await sent(send());
    const undo = await call('DELETE', `/api/outbox/${messageId}`, { cookie });
    expect(undo.status).toBe(204);
    expect(await read()).toMatchObject({ revision: 1, content: { body: CONTENT.body } });
    expect(await env.RAW.head(`messages/${messageId}/body.html`)).toBeNull();
    expect(await sent(send())).not.toBe(messageId);
  });

  it('repetir o pedido, mesmo ao mesmo tempo, dá uma mensagem só', async () => {
    const ids = await Promise.all([sent(send()), sent(send()), sent(send())]);
    expect(new Set(ids).size).toBe(1);
    expect(await sent(send())).toBe(ids[0]);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM messages').first('n')).toBe(1);
  });

  it.each<[string, Partial<DraftContent>, string]>([
    ['sem destinatário', { recipients: [] }, 'no_recipients'],
    [
      'endereço incompleto',
      { recipients: [{ kind: 'to', name: '', address: 'bia@' }] },
      'invalid_recipients',
    ],
    [
      'destinatários demais',
      {
        recipients: Array.from({ length: 51 }, (_, index) => ({
          kind: 'to' as const,
          name: '',
          address: `p${index.toString()}@example.org`,
        })),
      },
      'too_many_recipients',
    ],
    ['endereço de outra pessoa', { from: 'alheia@example.com' }, 'sender_not_allowed'],
  ])('recusa %s e mantém o rascunho', async (_, content, code) => {
    await save(1, { recipients: RECIPIENTS, ...content });
    expect(await errorCode(await send(2))).toBe(code);
    expect((await read()).revision).toBe(2);
  });

  it('só envia a revisão que a pessoa está vendo', async () => {
    await save(1, { recipients: RECIPIENTS, subject: 'Mudou em outra aba' });
    expect(await errorCode(await send(1))).toBe('draft_changed');
  });

  it('leva os anexos, e os arquivos do rascunho somem depois do envio', async () => {
    await upload(new Uint8Array([1, 2]), { 'Content-Type': 'application/pdf' });
    const messageId = await sent(send());
    expect(await files()).toBe(1);
    const email = await deliver(messageId);
    expect(email.mock.lastCall).toMatchObject([
      { attachments: [{ filename: 'a.pdf', type: 'application/pdf', disposition: 'attachment' }] },
    ]);
    expect(await files()).toBe(0);
    const file = await call('GET', `/api/messages/${messageId}/attachments/0`, { cookie });
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  it('a imagem vai no corpo, e a que foi tirada dele não vai', async () => {
    const image = await uploadImage(new Uint8Array([7]));
    await uploadImage(new Uint8Array([8]));
    await save(1, { recipients: RECIPIENTS, body: picture(image, 'Vista "norte"') });
    const email = await deliver(await sent(send(2)));
    const contentId = `${image}@andoriko`;
    expect(email.mock.lastCall).toMatchObject([
      {
        text: '[Vista "norte"]',
        html:
          `<div><img src="cid:${contentId}" alt="Vista &quot;norte&quot;" width="320" ` +
          'style="max-width:100%;height:auto"></div>',
        attachments: [{ type: 'image/png', disposition: 'inline', contentId }],
      },
    ]);
    expect((email.mock.lastCall?.[0] as { attachments: unknown[] }).attachments).toHaveLength(1);
  });

  it('não envia com uma imagem que não está mais guardada', async () => {
    await save(1, { recipients: RECIPIENTS, body: picture(newId()) });
    expect(await errorCode(await send(2))).toBe('attachment_missing');
  });

  it('sem o arquivo de um anexo, não envia e não deixa sobras', async () => {
    await upload(new Uint8Array(1));
    const stored = async () => (await env.RAW.list({ prefix: 'messages/' })).objects.length;
    const before = await stored();
    const { objects } = await env.RAW.list({ prefix: `drafts/${id}/` });
    await env.RAW.delete(objects.map(({ key }) => key));
    expect(await errorCode(await send())).toBe('attachment_missing');
    expect(await stored()).toBe(before);
    expect(await list()).toHaveLength(1);
  });

  it('ninguém mais envia', async () => {
    expect((await send(1, await addPerson())).status).toBe(404);
    expect((await send(1, '')).status).toBe(401);
    expect(await list()).toHaveLength(1);
  });

  it('sem o corpo guardado, tenta de novo em vez de mandar só o texto', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const messageId = await sent(send());
    await env.RAW.delete(`messages/${messageId}/body.html`);
    expect(await deliver(messageId)).not.toHaveBeenCalled();
    const status = env.DB.prepare('SELECT status FROM outbox').first('status');
    expect(await status).toBe('scheduled');
  });
});

describe('acesso', () => {
  it('ninguém mais lê, altera, apaga nem anexa', async () => {
    await save(0);
    const { id: attachmentId } = draftAttachmentSchema.parse(
      await (await upload(new Uint8Array(1))).json(),
    );
    const other = await addPerson();
    expect(await list(other)).toEqual([]);
    const refused = [
      await call('GET', `/api/drafts/${id}`, { cookie: other }),
      await save(1, { body: say('invadido') }, other),
      await call('DELETE', `/api/drafts/${id}`, { cookie: other }),
      await upload(new Uint8Array(1), {}, other),
      await call('GET', `/api/drafts/${id}/attachments/${attachmentId}`, { cookie: other }),
      await call('DELETE', `/api/drafts/${id}/attachments/${attachmentId}`, { cookie: other }),
    ];
    expect(refused.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await save(0, { body: say('invadido') }, other)).ok).toBe(false);
    // Nem para dentro, nem para fora de um rascunho de outra pessoa.
    const own = newId();
    await save(0, {}, other, own);
    expect((await copy(id, own, other)).status).toBe(404);
    expect((await copy(own, id, other)).status).toBe(404);
    expect(await read()).toMatchObject({ revision: 1, content: CONTENT });
    expect(await files()).toBe(1);
  });

  it('exige sessão', async () => {
    const responses = [
      await call('GET', '/api/drafts'),
      await call('GET', `/api/drafts/${id}`),
      await save(0, {}, ''),
      await call('DELETE', `/api/drafts/${id}`),
      await upload(new Uint8Array(1), {}, ''),
      await call('GET', `/api/drafts/${id}/attachments/${newId()}`),
      await call('DELETE', `/api/drafts/${id}/attachments/${newId()}`),
      await copy(newId(), id, ''),
    ];
    expect(responses.map(({ status }) => status)).toEqual(Array(8).fill(401));
  });
});
