import { overviewSchema } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { mail, process, store } from '../../../test/mail';
import { newId } from '../../ids';

const DAY = 24 * 60 * 60_000;
const URL = '/api/overview';
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

let owner: string;
async function read(query = '') {
  const response = await call('GET', `${URL}${query}`, { cookie: owner });
  expect(response.status).toBe(200);
  return overviewSchema.parse(await response.json());
}
async function addDelivery(status: string, receivedAt: number, recipient = 'contato@example.com') {
  const id = newId();
  await run(
    'INSERT INTO inbound_deliveries VALUES (?, ?, 10, ?, ?)',
    id,
    recipient,
    receivedAt,
    status,
  );
  return id;
}
async function addSent(status: string, sendAt: number, outcomes: (string | null)[] = []) {
  const id = newId();
  await run(
    `INSERT INTO messages (id, mailbox_id, thread_id, folder, fingerprint, from_name, from_address,
       subject, snippet, text, size, received_at)
     VALUES (?, 'm1', ?, 'sent', ?, '', 'contato@example.com', 'Segredo', '', '', 1, 1)`,
    id,
    id,
    id,
  );
  await run(
    'INSERT INTO outbox (message_id, status, send_at, changed_at) VALUES (?, ?, ?, 1)',
    id,
    status,
    sendAt,
  );
  for (const [position, outcome] of outcomes.entries()) {
    await run(
      "INSERT INTO message_recipients VALUES (?, ?, 'to', '', 'x@example.org', ?, NULL)",
      id,
      position,
      outcome,
    );
  }
}

beforeEach(async () => {
  await resetDatabase();
  await run('DELETE FROM inbound_deliveries');
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
  await run("INSERT INTO mailboxes (id, name, created_at) VALUES ('m1', 'Contato', 1)");
  await run("INSERT INTO addresses VALUES ('contato@example.com', 'm1')");
});

describe('visão geral', () => {
  it('avisa do backup que falhou ou que não termina há dias', async () => {
    const add = (id: string, status: string, startedAt: number) =>
      run(
        `INSERT INTO backups (id, trigger, status, phase, started_at, changed_at)
         VALUES (?, 'automatic', ?, 'files', ?, 1)`,
        id,
        status,
        startedAt,
      );
    const now = Date.now();
    expect((await read()).backupProblem).toBeNull();
    await add('1', 'complete', now - 3 * DAY);
    expect((await read()).backupProblem).toBe('late');
    await add('2', 'complete', now - DAY);
    expect((await read()).backupProblem).toBeNull();
    await add('3', 'failed', now);
    expect((await read()).backupProblem).toBe('failed');
  });

  it('conta por dia, com os vazios, e só o que chegou ou saiu', async () => {
    const now = Date.now();
    await addDelivery('processed', now);
    await addDelivery('processed', now - 29 * DAY);
    await addDelivery('processed', now - 31 * DAY);
    await addDelivery('duplicate', now);
    await addSent('sent', now, ['delivered', 'bounced', null]);
    await addSent('failed', now);
    await addSent('unknown', now);
    await addSent('scheduled', now + DAY);
    const overview = await read();
    expect(overview.days).toHaveLength(30);
    expect(overview.days[0]?.received).toBe(1);
    expect(overview.days.at(-1)).toEqual({
      date: new Date(now).toISOString().slice(0, 10),
      received: 1,
      sent: 1,
    });
    expect(overview.days.reduce((total, { received }) => total + received, 0)).toBe(2);
    expect(overview.outcomes).toEqual({
      delivered: 1,
      delayed: 0,
      bounced: 1,
      complained: 0,
      unknown: 1,
    });
    expect([overview.unsent, overview.sentThisMonth]).toEqual([2, 1]);
    expect(overview.databaseBytes).toBeGreaterThan(0);
    expect(JSON.stringify(overview)).not.toContain('Segredo');
  });

  it('o dia é o de quem olha', async () => {
    const midnight = Math.floor(Date.now() / DAY) * DAY;
    await addDelivery('processed', midnight - 60 * 60_000);
    const received = async (query: string) =>
      (await read(query)).days.filter(({ received: total }) => total > 0).map(({ date }) => date);
    const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
    expect(await received('')).toEqual([dayOf(midnight - DAY)]);
    expect(await received('?offset=120')).toEqual([dayOf(midnight)]);
    for (const query of ['?offset=900', '?offset=x', '?outro=1']) {
      expect((await call('GET', `${URL}${query}`, { cookie: owner })).status).toBe(400);
    }
  });
});

describe('entregas com falha', () => {
  const retry = (id: string) =>
    call('POST', `${URL}/failed-deliveries/${id}/retry`, { cookie: owner });

  it('tenta de novo sem duplicar, e registra uma vez só', async () => {
    const id = await store(mail(), 'contato@example.com');
    await run(
      "INSERT INTO inbound_deliveries VALUES (?, 'contato@example.com', 10, 1, 'failed')",
      id,
    );
    expect((await read()).failedDeliveries).toEqual([
      { id, recipient: 'contato@example.com', receivedAt: 1, size: 10, hasMailbox: true },
    ]);
    expect((await retry(id)).status).toBe(204);
    expect((await retry(id)).status).toBe(204);
    await process(id);
    await process(id);
    expect(await env.DB.prepare('SELECT count(*) n FROM messages').first('n')).toBe(1);
    expect((await read()).failedTotal).toBe(0);
    const log = await env.DB.prepare('SELECT event FROM audit_log').all<{ event: string }>();
    expect(log.results.filter(({ event }) => event.includes('delivery_retried'))).toHaveLength(1);
  });

  it('avisa quando o endereço não está em uma caixa aberta', async () => {
    await addDelivery('failed', 2, 'sumiu@example.com');
    await addDelivery('failed', 1);
    const failed = async () => (await read()).failedDeliveries.map(({ hasMailbox }) => hasMailbox);
    expect(await failed()).toEqual([false, true]);
    await run('UPDATE mailboxes SET deletes_at = 9e15');
    expect(await failed()).toEqual([false, false]);
  });

  it('não mexe na que já chegou, nem na que não existe', async () => {
    const id = await addDelivery('processed', 1);
    expect((await retry(id)).status).toBe(204);
    const status = 'SELECT status FROM inbound_deliveries';
    expect(await env.DB.prepare(status).first('status')).toBe('processed');
    expect((await retry(newId())).status).toBe(404);
  });
});
