import { scryptSync, timingSafeEqual } from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2.js';
import PostalMime from 'postal-mime';

interface Env {
  DB: D1Database;
  RAW: R2Bucket;
  INBOUND: Queue<InboundJob>;
  /** Secret do Worker: sem ele, nenhuma rota responde. */
  PROBE_TOKEN: string;
}

interface InboundJob {
  key: string;
  deliveryKey: string;
  recipient: string;
}

const encoder = new TextEncoder();
const PASSWORD = 'senha-ficticia-de-teste';

function isAuthorized(request: Request, env: Env): boolean {
  const received = encoder.encode(request.headers.get('authorization') ?? '');
  const expected = encoder.encode(`Bearer ${env.PROBE_TOKEN}`);
  return (
    Boolean(env.PROBE_TOKEN) &&
    received.byteLength === expected.byteLength &&
    timingSafeEqual(received, expected)
  );
}

function intParam(url: URL, name: string, fallback: number, max: number): number {
  const value = Number(url.searchParams.get(name) ?? fallback);
  return Number.isInteger(value) && value > 0 && value <= max ? value : fallback;
}

// --- Pergunta 1: custo de senha e passkey ---

async function pbkdf2(iterations: number, salt: Uint8Array): Promise<number> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(PASSWORD), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations };
  return (await crypto.subtle.deriveBits(params, key, 256)).byteLength;
}

async function verifyEs256(times: number): Promise<boolean> {
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const pair = (await crypto.subtle.generateKey(algorithm, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const signing = { name: 'ECDSA', hash: 'SHA-256' };
  const data = encoder.encode('desafio ficticio');
  const signature = await crypto.subtle.sign(signing, pair.privateKey, data);
  let valid = true;
  for (let i = 0; i < times; i++) {
    valid = (await crypto.subtle.verify(signing, pair.publicKey, signature, data)) && valid;
  }
  return valid;
}

async function measureAuth(url: URL): Promise<unknown> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  switch (url.pathname) {
    case '/auth/base':
      return 'sem trabalho';
    case '/auth/pbkdf2':
      return pbkdf2(intParam(url, 'n', 100_000, 1_000_000), salt);
    case '/auth/scrypt': {
      const N = 2 ** intParam(url, 'log2n', 14, 17);
      const p = intParam(url, 'p', 5, 10);
      const maxmem = 256 * N * 8;
      return scryptSync(PASSWORD, salt, 32, { N, r: 8, p, maxmem }).byteLength;
    }
    case '/auth/argon2id': {
      const m = intParam(url, 'm', 19_456, 65_536);
      const t = intParam(url, 't', 2, 5);
      return argon2id(encoder.encode(PASSWORD), salt, { m, t, p: 1 }).byteLength;
    }
    case '/auth/es256':
      return verifyEs256(intParam(url, 'n', 1, 100));
    default:
      return undefined;
  }
}

// --- Pergunta 2: leitura de MIME ---

/** Mensagem fictícia com texto, HTML e um anexo que completa o tamanho pedido. */
function buildMessage(bytes: number): Uint8Array {
  const line = 'QUFB'.repeat(19) + '\r\n';
  const head = [
    'From: Remetente <remetente@example.com>',
    'To: destino@example.com',
    'Subject: =?UTF-8?Q?Mensagem_fict=C3=ADcia?=',
    `Message-ID: <${crypto.randomUUID()}@example.com>`,
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="limite"',
    '',
    '--limite',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Texto de teste.',
    '--limite',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>Texto de <strong>teste</strong>.</p>',
    '--limite',
    'Content-Type: application/octet-stream; name="anexo.bin"',
    'Content-Disposition: attachment; filename="anexo.bin"',
    'Content-Transfer-Encoding: base64',
    '',
    '',
  ].join('\r\n');
  const tail = '--limite--\r\n';
  const lines = Math.max(1, Math.floor((bytes - head.length - tail.length) / line.length));
  const out = new Uint8Array(head.length + lines * line.length + tail.length);
  encoder.encodeInto(head, out);
  const encodedLine = encoder.encode(line);
  for (let i = 0; i < lines; i++) out.set(encodedLine, head.length + i * line.length);
  encoder.encodeInto(tail, out.subarray(out.length - tail.length));
  return out;
}

async function putSample(url: URL, env: Env): Promise<unknown> {
  const raw = buildMessage(intParam(url, 'bytes', 10_240, 25 * 1024 * 1024));
  const key = `amostra/${raw.byteLength}.eml`;
  await env.RAW.put(key, raw);
  return { key, bytes: raw.byteLength };
}

async function parseStored(key: string, env: Env) {
  const object = await env.RAW.get(key);
  if (!object) throw new Error('original não encontrado');
  // O stream evita manter o original inteiro e o resultado na memória ao mesmo tempo.
  return PostalMime.parse(object.body);
}

// --- Pergunta 8: busca com muitas mensagens ---

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS messages (
     id INTEGER PRIMARY KEY, mailbox_id INTEGER NOT NULL, delivery_key TEXT NOT NULL UNIQUE,
     subject TEXT NOT NULL, body TEXT NOT NULL, received_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS messages_by_mailbox ON messages (mailbox_id, received_at DESC)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS message_search USING fts5(
     subject, body, content='messages', content_rowid='id',
     tokenize='unicode61 remove_diacritics 2', prefix='2 3')`,
  `CREATE TRIGGER IF NOT EXISTS messages_after_insert AFTER INSERT ON messages BEGIN
     INSERT INTO message_search (rowid, subject, body) VALUES (new.id, new.subject, new.body);
   END`,
  `CREATE TABLE IF NOT EXISTS attempts (
     id INTEGER PRIMARY KEY, delivery_key TEXT NOT NULL, subject TEXT NOT NULL, at INTEGER NOT NULL)`,
];

const WORDS =
  'reunião contrato fatura pedido entrega projeto cliente prazo proposta relatório equipe agenda viagem compra recibo suporte senha acesso revisão lançamento'.split(
    ' ',
  );

/** Insere um lote gerado pelo próprio SQLite, em 3 caixas, com palavras de frequência variada. */
async function seed(url: URL, env: Env): Promise<unknown> {
  const count = intParam(url, 'n', 5_000, 10_000);
  await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
  const word = (salt: number) =>
    `json_extract(?1, '$[' || ((base + i) * ${salt} % ${WORDS.length}) || ']')`;
  const body = [3, 7, 11, 13, 17].map(word).join(` || ' ' || `);
  const result = await env.DB.prepare(
    `WITH RECURSIVE start AS (SELECT coalesce(max(id), 0) AS base FROM messages),
       seq(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM seq WHERE i < ?2)
     INSERT INTO messages (mailbox_id, delivery_key, subject, body, received_at)
     SELECT (base + i) % 3, 'seed:' || (base + i), ${word(19)} || ' ' || (base + i),
       ${body} || ' código' || ((base + i) % 5000) || ' ' || hex(randomblob(400)), base + i
     FROM seq, start`,
  )
    .bind(JSON.stringify(WORDS), count)
    .run();
  return result.meta;
}

async function search(url: URL, env: Env): Promise<unknown> {
  const terms = url.searchParams.get('q') ?? 'contrato';
  const { results, meta } = await env.DB.prepare(
    `SELECT m.id, m.subject FROM message_search s JOIN messages m ON m.id = s.rowid
     WHERE message_search MATCH ?1 AND m.mailbox_id = ?2
     ORDER BY m.received_at DESC LIMIT 50`,
  )
    .bind(terms, intParam(url, 'mailbox', 1, 3))
    .all();
  return { found: results.length, meta };
}

async function handle(url: URL, env: Env): Promise<unknown> {
  if (url.pathname.startsWith('/auth/')) return measureAuth(url);
  switch (url.pathname) {
    case '/mime/amostra':
      return putSample(url, env);
    case '/mime/ler': {
      const mail = await parseStored(url.searchParams.get('key') ?? '', env);
      return { subject: mail.subject, attachments: mail.attachments.length };
    }
    case '/busca/gerar':
      return seed(url, env);
    case '/busca':
      return search(url, env);
    case '/recebidas':
      return (
        await env.DB.prepare(
          `SELECT id, delivery_key, subject FROM messages WHERE delivery_key NOT LIKE 'seed:%' ORDER BY id DESC LIMIT 20`,
        ).all()
      ).results;
    case '/tentativas':
      return (await env.DB.prepare('SELECT * FROM attempts ORDER BY id DESC LIMIT 50').all())
        .results;
    default:
      return undefined;
  }
}

const FAILED_ATTEMPTS = 2;

/** Registra a tentativa e devolve quantas já houve para a mesma entrega. */
async function recordAttempt(key: string, subject: string, env: Env): Promise<number> {
  await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
  const [, count] = await env.DB.batch<{ total: number }>([
    env.DB.prepare('INSERT INTO attempts (delivery_key, subject, at) VALUES (?1, ?2, ?3)').bind(
      key,
      subject,
      Date.now(),
    ),
    env.DB.prepare('SELECT count(*) AS total FROM attempts WHERE delivery_key = ?1').bind(key),
  ]);
  return count?.results[0]?.total ?? 1;
}

/**
 * Estável entre tentativas: o original muda de uma para outra (cabeçalho Received).
 * Simplificação da prova: o produto também compara o conteúdo, porque o Message-ID pode repetir.
 */
async function deliveryKey(message: ForwardableEmailMessage): Promise<string> {
  const id = message.headers.get('message-id');
  if (!id) return `sem-id:${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${message.to}\n${id}`));
  return `id:${Buffer.from(digest).toString('hex')}`;
}

export default {
  async fetch(request, env) {
    if (!isAuthorized(request, env)) return new Response(null, { status: 404 });
    const started = Date.now();
    try {
      const result = await handle(new URL(request.url), env);
      if (result === undefined) return new Response(null, { status: 404 });
      return Response.json({ result, wallMs: Date.now() - started });
    } catch (error) {
      return Response.json({ error: String(error) }, { status: 500 });
    }
  },

  // --- Pergunta 3: o assunto escolhe a falha a simular, só nas primeiras tentativas ---
  async email(message, env) {
    const subject = message.headers.get('subject') ?? '';
    const stableKey = await deliveryKey(message);
    const shouldFail = (await recordAttempt(stableKey, subject, env)) <= FAILED_ATTEMPTS;
    if (shouldFail && subject.includes('[erro]')) throw new Error('falha simulada antes de gravar');
    if (subject.includes('[recusa]')) {
      message.setReject('Recusa simulada');
      return;
    }
    const key = `entrada/${crypto.randomUUID()}.eml`;
    const raw = await new Response(message.raw).arrayBuffer();
    await env.RAW.put(key, raw);
    if (shouldFail && subject.includes('[fila]'))
      throw new Error('falha simulada depois de gravar');
    await env.INBOUND.send({ key, deliveryKey: stableKey, recipient: message.to });
  },

  async queue(batch, env) {
    await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
    for (const job of batch.messages) {
      const mail = await parseStored(job.body.key, env);
      await env.DB.prepare(
        `INSERT INTO messages (mailbox_id, delivery_key, subject, body, received_at)
         VALUES (0, ?1, ?2, ?3, ?4) ON CONFLICT (delivery_key) DO NOTHING`,
      )
        .bind(job.body.deliveryKey, mail.subject ?? '', mail.text ?? '', Date.now())
        .run();
      job.ack();
    }
  },
} satisfies ExportedHandler<Env, InboundJob>;
