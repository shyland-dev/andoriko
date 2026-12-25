import {
  draftAttachmentSchema,
  draftListSchema,
  draftSaveResultSchema,
  draftSchema,
  FILE_NAME_HEADER,
  MAX_ATTACHMENTS_SIZE,
  MAX_DRAFTS,
  type DraftContent,
} from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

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

const CONTENT: DraftContent = {
  from: 'contato@example.com',
  recipients: [
    { kind: 'to', name: 'Bia', address: 'bia@example.org' },
    { kind: 'bcc', name: '', address: 'incompleto' },
  ],
  subject: 'Orçamento',
  text: 'Segue o\nvalor.',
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
) =>
  exports.default.fetch(`${ORIGIN}/api/drafts/${id}/attachments`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: as, [FILE_NAME_HEADER]: 'a.pdf', ...headers },
    body: content,
  });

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
    expect(await saved(save(1, { text: 'primeira aba' }))).toBe(2);
    const response = await save(1, { text: 'segunda aba' });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('draft_changed');
    expect((await read()).content.text).toBe('primeira aba');
  });

  it('ao mesmo tempo, só uma gravação vale', async () => {
    await save(0);
    const responses = await Promise.all(['a', 'b', 'c'].map((text) => save(1, { text })));
    expect(responses.map(({ status }) => status).toSorted()).toEqual([200, 409, 409]);
    expect((await read()).revision).toBe(2);
  });

  it('repetir uma gravação sem resposta dá o mesmo resultado', async () => {
    expect(await saved(save(0))).toBe(1);
    expect(await saved(save(0))).toBe(1);
    expect(await saved(save(1, { text: 'novo' }))).toBe(2);
    expect(await saved(save(1, { text: 'novo' }))).toBe(2);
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
    ['texto grande demais', { text: 'a'.repeat(400_001) }],
  ] as [string, Partial<DraftContent>][])('recusa %s', async (_, content) => {
    expect((await save(0, content)).status).toBe(400);
  });

  it('para no limite de rascunhos', async () => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO drafts SELECT 'r' || i, (SELECT id FROM users), '', '[]', '', '', 1, 0 FROM n`,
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
      await save(1, { text: 'invadido' }, other),
      await call('DELETE', `/api/drafts/${id}`, { cookie: other }),
      await upload(new Uint8Array(1), {}, other),
      await call('DELETE', `/api/drafts/${id}/attachments/${attachmentId}`, { cookie: other }),
    ];
    expect(refused.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
    expect((await save(0, { text: 'invadido' }, other)).ok).toBe(false);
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
      await call('DELETE', `/api/drafts/${id}/attachments/${newId()}`),
    ];
    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401, 401, 401]);
  });
});
