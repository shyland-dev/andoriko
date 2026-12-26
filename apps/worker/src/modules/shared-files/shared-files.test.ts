import {
  draftAttachmentListSchema,
  draftAttachmentSchema,
  draftSchema,
  draftSendResultSchema,
  FILE_NAME_HEADER,
  MAX_SHARED_FILE_SIZE,
  MAX_SHARED_FILES,
  SHARED_FILE_DAYS,
  sharedFileSchema,
} from '@andoriko/contracts';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, ORIGIN, resetDatabase, SETUP } from '../../../test/api';
import { newId } from '../../ids';
import { removeUnusedFiles } from './shared-files.service';

const DAY = 24 * 60 * 60 * 1_000;
const BYTES = new Uint8Array([1, 2, 3]);

let cookie: string;
let id: string;

const save = (draft = id) =>
  call('PUT', `/api/drafts/${draft}`, {
    cookie,
    body: {
      revision: 0,
      content: {
        from: 'contato@example.com',
        recipients: [{ kind: 'to', name: '', address: 'bia@example.org' }],
        subject: 'Vídeo',
        body: [{ type: 'paragraph', content: [{ type: 'text', text: 'Segue.' }] }],
        source: null,
      },
    },
  });

const share = (file = newId(), headers: Record<string, string> = {}, as = cookie) =>
  exports.default.fetch(`${ORIGIN}/api/drafts/${id}/shared-files/${file}`, {
    method: 'PUT',
    headers: {
      Origin: ORIGIN,
      Cookie: as,
      'Content-Type': 'text/html',
      'Content-Length': BYTES.byteLength.toString(),
      [FILE_NAME_HEADER]: encodeURIComponent('vídeo <1>.mov'),
      ...headers,
    },
    body: BYTES,
  });

async function send(sendAt?: number) {
  const response = await call('POST', `/api/drafts/${id}/send`, {
    cookie,
    body: { revision: 1, filesHeading: 'Por link:', sendAt },
  });
  expect(response.status).toBe(202);
  const { messageId } = draftSendResultSchema.parse(await response.json());
  const body = await call('GET', `/api/messages/${messageId}/body`, { cookie });
  const { html, text } = await body.json<{ html: string; text: string }>();
  const [, file = '', token = ''] = /\/file\/([\w-]{36})#([\w-]{43})/.exec(html) ?? [];
  return { messageId, html, text, file, token };
}

const describeFile = (file: string, token: string) =>
  call('POST', `/api/shared-files/${file}`, { body: { token } });

/** Como o navegador faz: sem sessão e, pela política de referência da página, com origem nula. */
const download = (file: string, token: string) =>
  exports.default.fetch(`${ORIGIN}/api/shared-files/${file}/download`, {
    method: 'POST',
    headers: { Origin: 'null' },
    body: new URLSearchParams({ token }),
  });

const stored = async (draft = id) =>
  (await env.RAW.list({ prefix: `shared/${draft}/` })).objects.length;

const registered = () =>
  env.DB.prepare('SELECT count(*) AS n FROM shared_files WHERE draft_id = ?').bind(id).first('n');

async function read() {
  return draftSchema.parse(await (await call('GET', `/api/drafts/${id}`, { cookie })).json());
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  id = newId();
  const mailbox = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'C', 0)").bind(mailbox),
    env.DB.prepare(
      'INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users',
    ).bind(mailbox),
    env.DB.prepare("INSERT INTO addresses VALUES ('contato@example.com', ?)").bind(mailbox),
  ]);
  await save();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('arquivo por link', () => {
  it('guarda, mostra no rascunho, e a mensagem leva o link no lugar do arquivo', async () => {
    const response = await share();
    expect(response.status).toBe(201);
    const file = draftAttachmentSchema.parse(await response.json());
    expect(file).toMatchObject({ fileName: 'vídeo <1>.mov', size: 3, isShared: true });
    expect((await read()).attachments).toEqual([file]);

    const sent = await send();
    expect(sent.file).toBe(file.id);
    expect(sent.html).toContain('Por link:');
    expect(sent.html).toContain('vídeo &lt;1&gt;.mov</a> (1 KB)');
    expect(sent.text).toContain(`${ORIGIN}/file/${file.id}#${sent.token}`);
    const count = env.DB.prepare('SELECT count(*) AS n FROM attachments').first('n');
    expect(await count).toBe(0);
  });

  it('em mensagem agendada, a validade conta da hora de sair', async () => {
    await share();
    const sendAt = Date.now() + 40 * DAY;
    const { file, token } = await send(sendAt);
    const info = sharedFileSchema.parse(await (await describeFile(file, token)).json());
    expect(info.expiresAt).toBe(sendAt + SHARED_FILE_DAYS * DAY);
  });

  it('quem tem o link vê e baixa sem conta, e o arquivo nunca abre como página', async () => {
    await share();
    const { file, token } = await send();
    const info = sharedFileSchema.parse(await (await describeFile(file, token)).json());
    expect(info).toMatchObject({ fileName: 'vídeo <1>.mov', size: 3 });
    expect(Math.round((info.expiresAt - Date.now()) / DAY)).toBe(SHARED_FILE_DAYS);

    const response = await download(file, token);
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(response.headers.get('Content-Disposition')).toMatch(/^attachment/);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
  });

  it('link vencido, adulterado ou de outro arquivo não abre', async () => {
    const other = newId();
    await share(other);
    await share();
    const { file, token } = await send();
    const wrong = `${token.startsWith('A') ? 'B' : 'A'}${token.slice(1)}`;
    const another = file === other ? newId() : other;
    for (const [target, proof] of [
      [file, wrong],
      [another, token],
      [newId(), token],
      ['x', token],
    ] as const) {
      expect((await describeFile(target, proof)).status).toBe(404);
      expect((await download(target, proof)).status).toBe(404);
    }
    expect((await download(file, '')).status).toBe(404);

    const later = Date.now() + SHARED_FILE_DAYS * DAY + 1;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect((await describeFile(file, token)).status).toBe(404);
    expect((await download(file, token)).status).toBe(404);
  });

  it('desfazer devolve o rascunho com o arquivo', async () => {
    await share();
    const { messageId } = await send();
    await call('DELETE', `/api/outbox/${messageId}`, { cookie });
    expect((await read()).attachments).toHaveLength(1);
  });

  it('repetir não duplica, e remover ou excluir o rascunho apaga o arquivo', async () => {
    const file = newId();
    await share(file);
    expect((await share(file)).status).toBe(201);
    expect((await read()).attachments).toHaveLength(1);
    await call('DELETE', `/api/drafts/${id}/attachments/${file}`, { cookie });
    expect(await stored()).toBe(0);

    await share();
    await call('DELETE', `/api/drafts/${id}`, { cookie });
    expect(await stored()).toBe(0);
    expect(await registered()).toBe(0);
  });

  it('separar o rascunho copia o arquivo, com um link próprio', async () => {
    const file = newId();
    await share(file);
    const copy = newId();
    await save(copy);
    const path = `/api/drafts/${copy}/attachments`;
    const response = await call('POST', path, { cookie, body: { from: id } });
    const { attachments } = draftAttachmentListSchema.parse(await response.json());
    expect(attachments).toMatchObject([{ size: 3, isShared: true }]);
    expect(attachments[0]?.id).not.toBe(file);
    expect(await stored(copy)).toBe(1);
  });

  it('o cron apaga só o que venceu ou ficou sem rascunho', async () => {
    await share();
    await removeUnusedFiles(env, Date.now() + 90 * DAY);
    expect(await stored()).toBe(1);

    // Enviado: o rascunho some, e o link continua até vencer.
    await send();
    await env.DB.prepare('DELETE FROM drafts').run();
    await removeUnusedFiles(env, Date.now() + (SHARED_FILE_DAYS - 1) * DAY);
    expect(await stored()).toBe(1);
    await removeUnusedFiles(env, Date.now() + (SHARED_FILE_DAYS + 1) * DAY);
    expect(await stored()).toBe(0);
    expect(await registered()).toBe(0);
  });

  it('recusa o que passa do limite, sem deixar sobras', async () => {
    const tooBig = await share(newId(), {
      'Content-Length': (MAX_SHARED_FILE_SIZE + 1).toString(),
    });
    expect(await errorCode(tooBig)).toBe('attachments_too_large');
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO shared_files SELECT 'f' || i, ?, '', '', 1, NULL FROM n`,
    )
      .bind(MAX_SHARED_FILES, id)
      .run();
    expect((await share()).status).toBe(413);
    expect(await stored()).toBe(0);
  });

  it('ninguém mais guarda, baixa nem remove pelo rascunho', async () => {
    const file = newId();
    await share(file);
    await env.DB.prepare(
      "INSERT INTO users (id, name, email, password_hash, created_at) VALUES ('outra', 'R', 'r@example.com', 'x', 0)",
    ).run();
    await env.DB.prepare("UPDATE drafts SET user_id = 'outra' WHERE id = ?").bind(id).run();
    const path = `/api/drafts/${id}/attachments/${file}`;
    expect((await share()).status).toBe(404);
    expect((await call('GET', path, { cookie })).status).toBe(404);
    expect((await call('DELETE', path, { cookie })).status).toBe(404);
    expect((await share(newId(), {}, '')).status).toBe(401);
    expect(await stored()).toBe(1);
  });
});
