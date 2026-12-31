import { sendingDomainListSchema, type MessageId } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import PostalMime from 'postal-mime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, errorCode, resetDatabase, SETUP } from '../../../test/api';
import { newId } from '../../ids';
import { signAwsRequest } from './aws-signature';
import { openProvider } from './open-provider';
import type { OutgoingMessage } from './send-provider';
import { createSesProvider } from './ses-provider';

const SECRET = 'segredo/muito+secreto';
const KEY_ID = 'AKIAIOSFODNN7EXAMPLE';
const SES_ID = '0102019a-0000-4000-8000-000000000000-000000';
const PIXEL = new Uint8Array(200_000).map((_, index) => index % 251);

const MESSAGE: OutgoingMessage = {
  id: newId() as MessageId,
  from: { name: 'Ana "Lu" Souza', address: 'Ana@example.com' },
  to: [{ name: 'João da Conceição', address: 'joao@example.org' }],
  cc: [{ name: '', address: 'caio@example.org' }],
  bcc: [{ name: 'Oculta', address: 'oculta@example.org' }],
  subject: 'Orçamento de dezembro 🎄',
  text: 'Olá',
  html: '<p>Olá</p>',
  attachments: [
    {
      fileName: 'relatório.pdf',
      contentType: 'application/pdf',
      contentId: null,
      isInline: false,
      content: PIXEL.buffer,
    },
  ],
  references: ['a@example.org', 'b@example.org'],
};

const ses = (region = 'sa-east-1') =>
  createSesProvider({ region, accessKeyId: KEY_ID }, SECRET, 'example.com');

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Lê o corpo inteiro antes de responder, como um servidor. */
function answer(status: number, body: unknown, errorName?: string): Sent[] {
  const requests: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    requests.push({
      url: input instanceof Request ? input.url : input.toString(),
      headers: init?.headers as Record<string, string>,
      body: await new Response(init?.body).text(),
    });
    const headers = errorName === undefined ? {} : { 'x-amzn-errortype': errorName };
    return Response.json(body, { status, headers });
  });
  return requests;
}

/** Refaz a assinatura a partir do que chegou, como o servidor faria. */
async function expectValidSignature({ url, headers, body }: Sent, region: string): Promise<void> {
  const time = headers['x-amz-date'] ?? '';
  const now = new Date(
    time.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'),
  );
  const expected = await signAwsRequest(
    { accessKeyId: KEY_ID, secretKey: SECRET, region, service: 'ses' },
    {
      method: 'POST',
      url: new URL(url),
      headers: { 'content-type': 'application/json' },
      bodyHash: await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)),
    },
    now,
  );
  expect(headers).toEqual(expected);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('assinatura da AWS', () => {
  it('dá o resultado do exemplo publicado pela AWS', async () => {
    const headers = await signAwsRequest(
      {
        accessKeyId: 'AKIDEXAMPLE',
        secretKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
        region: 'us-east-1',
        service: 'service',
      },
      {
        method: 'POST',
        url: new URL('https://example.amazonaws.com/'),
        headers: {},
        bodyHash: await crypto.subtle.digest('SHA-256', new Uint8Array()),
      },
      new Date('2015-08-30T12:36:00Z'),
    );
    expect(headers).toEqual({
      'x-amz-date': '20150830T123600Z',
      authorization:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b',
    });
  });
});

describe('Amazon SES', () => {
  it('envia a mensagem pronta, assinada, e a cópia oculta só vai no envelope', async () => {
    const sent = answer(200, { MessageId: SES_ID });
    const outcome = await ses().send(MESSAGE);
    expect(outcome).toEqual({ status: 'sent', rfcId: `${SES_ID}@sa-east-1.amazonses.com` });
    expect(sent).toHaveLength(1);
    const [request] = sent as [Sent];
    expect(request.url).toBe('https://email.sa-east-1.amazonaws.com/v2/email/outbound-emails');
    expect(JSON.stringify(request)).not.toContain(SECRET);
    await expectValidSignature(request, 'sa-east-1');

    const body = JSON.parse(request.body) as { Content: { Raw: { Data: string } } };
    expect(body).toMatchObject({
      FromEmailAddress: 'Ana@example.com',
      Destination: {
        ToAddresses: ['joao@example.org'],
        CcAddresses: ['caio@example.org'],
        BccAddresses: ['oculta@example.org'],
      },
    });
    const raw = atob(body.Content.Raw.Data);
    expect(raw).not.toContain('oculta@');
    const read = await PostalMime.parse(raw);
    expect(read).toMatchObject({
      from: MESSAGE.from,
      to: MESSAGE.to,
      subject: MESSAGE.subject,
      inReplyTo: '<b@example.org>',
    });
    expect(new Uint8Array(read.attachments[0]?.content as ArrayBuffer)).toEqual(PIXEL);
  });

  it('em us-east-1, o id tem outro domínio', async () => {
    answer(200, { MessageId: SES_ID });
    expect(await ses('us-east-1').send(MESSAGE)).toEqual({
      status: 'sent',
      rfcId: `${SES_ID}@email.amazonses.com`,
    });
  });

  it('aceito sem um id legível, conta como enviado', async () => {
    answer(200, {});
    expect(await ses().send(MESSAGE)).toEqual({ status: 'sent', rfcId: null });
  });

  const notVerified = (address: string) =>
    `Email address is not verified. The following identities failed the check in region SA-EAST-1: ${address}`;

  it.each([
    [403, 'UnrecognizedClientException', '', { status: 'failed', failure: 'credential_refused' }],
    [403, 'AccessDeniedException', '', { status: 'failed', failure: 'credential_refused' }],
    [
      400,
      'MessageRejected',
      notVerified('ana@example.com'),
      { status: 'failed', failure: 'sender_not_configured' },
    ],
    [
      400,
      'MessageRejected',
      notVerified('joao@example.org'),
      { status: 'failed', failure: 'recipient_refused' },
    ],
    [
      400,
      'MessageRejected',
      notVerified('joana@example.com, outra@example.org'),
      { status: 'failed', failure: 'recipient_refused' },
    ],
    [400, 'MessageRejected', 'spam', { status: 'failed', failure: 'rejected' }],
    [
      400,
      'MailFromDomainNotVerifiedException',
      '',
      { status: 'failed', failure: 'sender_not_configured' },
    ],
    [400, 'AccountSuspendedException', '', { status: 'failed', failure: 'account_suspended' }],
    [400, 'SendingPausedException', '', { status: 'failed', failure: 'account_suspended' }],
    [400, 'LimitExceededException', '', { status: 'postponed', failure: 'limit_reached' }],
    [400, 'ThrottlingException:http://x/', '', { status: 'postponed', failure: 'limit_reached' }],
    [429, 'TooManyRequestsException', '', { status: 'postponed', failure: 'limit_reached' }],
    [413, 'RequestEntityTooLargeException', '', { status: 'failed', failure: 'too_large' }],
    [503, 'ServiceUnavailable', '', { status: 'postponed', failure: 'unavailable' }],
    // Sem chave de repetição, repetir poderia mandar duas.
    [500, 'InternalFailure', '', { status: 'unknown' }],
    [408, 'RequestTimeoutException', '', { status: 'unknown' }],
  ])('%i %s %s', async (status, name, message, outcome) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    answer(status, { message }, name);
    expect(await ses().send(MESSAGE)).toEqual(outcome);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/@|segredo/);
  });

  it('se a conexão cai antes de tudo sair, tenta de novo; depois, fica em dúvida', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('caiu'));
    expect(await ses().send(MESSAGE)).toEqual({ status: 'postponed', failure: 'unavailable' });
    fetched.mockImplementation(async (_, init) => {
      await new Response(init?.body).arrayBuffer();
      throw new Error('caiu');
    });
    expect(await ses().send(MESSAGE)).toEqual({ status: 'unknown' });
  });

  it('se a conexão cai no meio, tenta de novo', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
      const reader = (init?.body as ReadableStream<Uint8Array>).getReader();
      await reader.read();
      await reader.read();
      throw new Error('caiu');
    });
    expect(await ses().send(MESSAGE)).toEqual({ status: 'postponed', failure: 'unavailable' });
  });

  it('uma mensagem pequena, que ninguém leu, também pode ser tentada de novo', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      throw new Error('não conectou');
    });
    const outcome = await ses().send({ ...MESSAGE, attachments: [] });
    expect(outcome).toEqual({ status: 'postponed', failure: 'unavailable' });
  });

  it.each([
    [400, 'BadRequestException', 'ok'],
    [400, 'ThrottlingException', 'unreachable'],
    [401, 'NotAuthorized', 'credential_refused'],
    [403, 'UnrecognizedClientException', 'credential_refused'],
    [500, 'InternalFailure', 'unreachable'],
  ])('confere a chave sem enviar nada: %i %s vira %s', async (status, name, result) => {
    const requests = answer(status, {}, name);
    expect(await ses().check()).toBe(result);
    const [sent] = requests as [Sent];
    expect(JSON.parse(sent.body)).toEqual({
      FromEmailAddress: 'no-reply@example.com',
      Content: { Raw: { Data: '' } },
    });
    await expectValidSignature(sent, 'sa-east-1');
  });

  it('sem resposta, não dá para conferir a chave', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('caiu'));
    expect(await ses().check()).toBe('unreachable');
  });
});

describe('domínio que envia pelo Amazon SES', () => {
  const PROVIDER = { kind: 'ses', region: 'sa-east-1', accessKeyId: KEY_ID };
  let cookie: string;

  beforeEach(async () => {
    await resetDatabase();
    cookie = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
    const id = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO mailboxes (id, name, created_at) VALUES (?, 'Caixa', 0)").bind(
        id,
      ),
      env.DB.prepare('INSERT INTO addresses (address, mailbox_id) VALUES (?, ?)').bind(
        'contato@example.com',
        id,
      ),
    ]);
  });

  const save = (fields: object) =>
    call('PUT', '/api/sending-domains/example.com', {
      cookie,
      body: { ...PROVIDER, credential: SECRET, ...fields },
    });

  const stored = () => env.DB.prepare('SELECT * FROM send_providers').first();

  it('guarda a chave secreta cifrada, que não volta e serve para enviar', async () => {
    answer(400, {}, 'BadRequestException');
    expect((await save({})).status).toBe(204);
    expect(JSON.stringify(await stored())).not.toContain(SECRET);
    const response = await call('GET', '/api/sending-domains', { cookie });
    const text = await response.text();
    expect(text).not.toContain(SECRET);
    expect(sendingDomainListSchema.parse(JSON.parse(text)).domains).toEqual([
      { domain: 'example.com', provider: PROVIDER },
    ]);

    const requests = answer(200, { MessageId: SES_ID });
    const outcome = await (await openProvider(env, 'contato@example.com')).send(MESSAGE);
    expect(outcome.status).toBe('sent');
    await expectValidSignature((requests as [Sent])[0], 'sa-east-1');
  });

  it('não guarda uma chave recusada', async () => {
    answer(403, {}, 'UnrecognizedClientException');
    const response = await save({});
    expect([response.status, await errorCode(response)]).toEqual([422, 'credential_refused']);
    expect(await stored()).toBeNull();
  });

  it.each([
    { region: 'evil.example.org/' },
    { region: 'sa-east-1.evil' },
    { region: 'saopaulo' },
    { region: undefined },
    { accessKeyId: 'ASIAIOSFODNN7EXAMPLE' },
    { accessKeyId: `${KEY_ID}/x` },
    { credential: '' },
  ])('recusa %j, e nada sai', async (fields) => {
    const requests = answer(400, {});
    expect((await save(fields)).status).toBe(400);
    expect(requests).toEqual([]);
  });
});
