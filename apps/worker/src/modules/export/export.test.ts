import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, OWNER, resetDatabase, SETUP, signIn } from '../../../test/api';
import { mail, receive } from '../../../test/mail';
import { newId } from '../../ids';
import { rawKeyOf } from '../inbound/inbound.service';
import { attachmentKeyOf, htmlKeyOf } from '../messages/message-files';
import { queueMessage } from '../outbound/outbound.service';
import type { MessageId, UserId } from '@andoriko/contracts';
import { MboxEscaper, mboxSeparator } from './mbox';

const OWN = newId();
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let cookie: string;

const request = (method: string, as = cookie, id: string = OWN) =>
  call(method, `/api/mailboxes/${id}/export`, { cookie: as });

/** Lê como outro programa leria: separa pelas linhas `From ` e tira um `>` das marcadas. */
async function exportAll(): Promise<{ separator: string; labels: string; content: string }[]> {
  const response = await request('GET');
  expect(response.status).toBe(200);
  const text = await response.text();
  if (text === '') return [];
  return text.split(/^(?=From )/m).map((entry) => {
    const [separator = '', labels = '', ...lines] = entry.split('\n');
    const content = lines.join('\n').replace(/^>(>*From )/gm, '$1');
    return { separator, labels: labels.trim(), content };
  });
}

async function write(sendAt?: number): Promise<MessageId> {
  const id = (await env.DB.prepare('SELECT id FROM users').first<UserId>('id')) ?? ('' as UserId);
  const outbound = { send: () => Promise.resolve() } as unknown as typeof env.OUTBOUND;
  await env.RAW.put('drafts/x', 'conteúdo do anexo');
  return queueMessage(
    { ...env, OUTBOUND: outbound },
    { id, name: 'Ana' },
    {
      from: 'contato@example.com',
      recipients: [
        { kind: 'to', name: 'Bia', address: 'bia@example.org' },
        { kind: 'bcc', name: '', address: 'oculta@example.org' },
      ],
      subject: 'Orçamento',
      text: 'Segue o valor.',
      html: '<p>Segue o <b>valor</b>.</p>',
      files: [
        {
          key: 'drafts/x',
          fileName: 'nota.txt',
          contentType: 'text/plain',
          contentId: null,
          isInline: false,
          size: 18,
        },
      ],
      ...(sendAt !== undefined && { sendAt }),
    },
  );
}

beforeEach(async () => {
  await resetDatabase();
  cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Contato/Geral', 1)", OWN);
  await run("INSERT INTO addresses VALUES ('contato@example.com', ?)", OWN);
  await run('INSERT INTO mailbox_members (mailbox_id, user_id) SELECT ?, id FROM users', OWN);
});

describe('exportar', () => {
  it('leva os originais sem mudança, com pasta, leitura e estrela', async () => {
    const tricky = mail({ subject: 'Um', body: 'From aqui\r\n>From ali\r\nFromage\r\nfim' });
    const first = await receive(tricky);
    const second = await receive(mail({ id: 'b@example.org', subject: 'Dois' }));
    await run(
      "UPDATE messages SET folder = 'trash', is_read = 1, is_starred = 1 WHERE id = ?",
      first,
    );

    const [one, two, ...others] = await exportAll();
    expect(others).toEqual([]);
    expect(one?.content).toBe(`${tricky}\n\n`);
    expect(one?.separator).toMatch(
      /^From joao@example\.org \w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}$/i,
    );
    expect(one?.labels).toBe('X-Gmail-Labels: Trash,Opened,Starred');
    expect(two?.labels).toBe('X-Gmail-Labels: Inbox,Unread');
    expect(two?.content).toBe(`${(await (await env.RAW.get(rawKeyOf(second)))?.text()) ?? ''}\n\n`);
  });

  it('monta as enviadas com HTML e anexo, sem revelar a cópia oculta', async () => {
    const id = await write();
    expect(await exportAll()).toEqual([]);
    await run("UPDATE outbox SET status = 'sent'");
    await run(
      'UPDATE messages SET rfc_id = ?, sent_at = ?',
      'abc@example.com',
      Date.UTC(2026, 11, 24),
    );

    const [sent] = await exportAll();
    expect(sent?.labels).toBe('X-Gmail-Labels: Sent,Opened');
    expect(sent?.content).toContain('Message-ID: <abc@example.com>\r\n');
    expect(sent?.content).toContain('Date: Thu, 24 Dec 2026 00:00:00 +0000\r\n');
    expect(sent?.content).toContain('filename="nota.txt"');
    expect(sent?.content).toContain('Content-Type: text/html');
    expect(sent?.content).not.toContain('oculta@example.org');
    expect(sent?.content).not.toContain('X-Andoriko-Incomplete');

    await env.RAW.delete([attachmentKeyOf(id, 0), htmlKeyOf(id)]);
    const [broken] = await exportAll();
    expect(broken?.content).toContain('X-Andoriko-Incomplete: yes');
  });

  it('uma recebida sem original é montada de novo, e as outras não param', async () => {
    const lost = await receive(mail({ id: 'a@example.org', subject: 'Perdida' }));
    await receive(mail({ id: 'b@example.org', subject: 'Inteira' }));
    await env.RAW.delete(rawKeyOf(lost));
    const entries = await exportAll();
    expect(entries).toHaveLength(2);
    expect(entries[0]?.content).toContain('Subject: Perdida');
    expect(entries[0]?.content).toContain('Message-ID: <a@example.org>');
  });

  it('agendadas não vão, e mais de uma página de mensagens vai na ordem', async () => {
    await write(Date.now() + 60 * 60_000);
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 450)
       INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name,
         from_address, subject, snippet, text, size, received_at, has_html, is_truncated,
         is_unreadable, is_read, is_starred, spf, dkim, dmarc)
       SELECT 'm' || i, ?, 't', 'archive', 'f' || i, '', 'a@example.org', 'n' || i, '', '', 0, i,
         0, 0, 0, 0, 0, 'none', 'none', 'none' FROM n`,
      OWN,
    );
    const subjects = (await exportAll()).map(
      ({ content }) => /^Subject: (.*)\r$/m.exec(content)?.[1],
    );
    expect(subjects).toEqual(
      Array.from({ length: 450 }, (_, index) => `n${(index + 1).toString()}`),
    );
  });

  it('dá nome ao arquivo e registra quem exportou', async () => {
    const response = await request('GET');
    expect(response.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename\*=UTF-8''Contato-Geral%20\d{4}-\d\d-\d\d\.mbox$/,
    );
    await response.body?.cancel();
    const { results } = await env.DB.prepare(
      "SELECT actor_name, event FROM audit_log WHERE event LIKE '%exported%'",
    ).all();
    expect(results).toEqual([
      { actor_name: 'Ana', event: '{"kind":"mailbox_exported","mailbox":"Contato/Geral"}' },
    ]);
  });

  it('é só de quem acessa a caixa, mesmo sendo dono, e com a identidade confirmada', async () => {
    await run(
      `INSERT INTO users (id, name, email, password_hash, role, created_at)
       SELECT ?, 'Rui', 'rui@example.com', password_hash, 'owner', 0 FROM users`,
      newId(),
    );
    const other = cookieOf(await signIn(OWNER.password, { email: 'rui@example.com' }));
    for (const method of ['GET', 'POST']) {
      expect((await request(method, '')).status).toBe(401);
      expect((await request(method, other)).status).toBe(404);
      expect((await request(method, cookie, newId())).status).toBe(404);
      expect((await request(method, cookie, 'x')).status).toBe(404);
    }
    expect((await request('POST')).status).toBe(204);

    await run('UPDATE mailboxes SET deletes_at = 1');
    expect((await request('GET')).status).toBe(404);
    await run('UPDATE mailboxes SET deletes_at = NULL');
    await run('UPDATE sessions SET verified_at = 0');
    for (const method of ['GET', 'POST']) expect((await request(method)).status).toBe(403);
  });
});

describe('MboxEscaper', () => {
  const TEXT = 'From a\nx From b\n>From c\n\n>>From d\nFro\nFrom\n>>\nFrom e';
  const ESCAPED = '>From a\nx From b\n>>From c\n\n>>>From d\nFro\nFrom\n>>\n>From e\n\n';

  it.each([1, 2, 3, 5, 7, 100])('marca igual em pedaços de %i', (size) => {
    const bytes = new TextEncoder().encode(TEXT);
    const escaper = new MboxEscaper();
    const pieces: Uint8Array[] = [];
    for (let start = 0; start < bytes.length; start += size) {
      pieces.push(...escaper.push(bytes.subarray(start, start + size)));
    }
    const all = [...pieces, escaper.end()].map((piece) => new TextDecoder().decode(piece));
    expect(all.join('')).toBe(ESCAPED);
  });

  it('separa as mensagens mesmo sem conteúdo ou com quebra no fim', () => {
    expect(new TextDecoder().decode(new MboxEscaper().end())).toBe('\n');
    const escaper = new MboxEscaper();
    escaper.push(new TextEncoder().encode('oi\n'));
    expect(new TextDecoder().decode(escaper.end())).toBe('\n');
  });

  it('um remetente estranho não quebra o separador', () => {
    const time = Date.UTC(2026, 11, 5, 3, 4, 5);
    expect(mboxSeparator('a b@example.org', time)).toBe(
      'From MAILER-DAEMON Sat Dec  5 03:04:05 2026\n',
    );
  });
});
