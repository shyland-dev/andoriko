import { timingSafeEqual } from 'node:crypto';

interface Env {
  DB: D1Database;
  EMAIL: SendEmail;
  SENDER: string;
  /** Secret do Worker: sem ele, nenhuma rota responde. */
  PROBE_TOKEN: string;
}

const encoder = new TextEncoder();
const SCHEMA = `CREATE TABLE IF NOT EXISTS send_events (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, payload TEXT NOT NULL, at INTEGER NOT NULL)`;

function isAuthorized(request: Request, env: Env): boolean {
  const received = encoder.encode(request.headers.get('authorization') ?? '');
  const expected = encoder.encode(`Bearer ${env.PROBE_TOKEN}`);
  return (
    Boolean(env.PROBE_TOKEN) &&
    received.byteLength === expected.byteLength &&
    timingSafeEqual(received, expected)
  );
}

async function record(kind: string, payload: unknown, env: Env): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(SCHEMA),
    env.DB.prepare('INSERT INTO send_events (kind, payload, at) VALUES (?1, ?2, ?3)').bind(
      kind,
      JSON.stringify(payload),
      Date.now(),
    ),
  ]);
}

/** Cada caso responde a uma parte da pergunta 5. */
function buildMessage(url: URL, env: Env): EmailMessageBuilder | undefined {
  const to = url.searchParams.getAll('to');
  const base = {
    from: { email: env.SENDER, name: 'Andoriko F0' },
    to,
    text: 'Mensagem de teste.',
    html: '<p>Mensagem de <strong>teste</strong>.</p>',
  };
  switch (url.searchParams.get('caso')) {
    case 'simples':
      return { ...base, subject: 'F0 simples' };
    case 'anexo':
      return {
        ...base,
        subject: 'F0 anexo com acentuação',
        attachments: [
          {
            content: encoder.encode('conteúdo do anexo'),
            filename: 'relatório.txt',
            type: 'text/plain',
            disposition: 'attachment',
          },
        ],
      };
    case 'resposta': {
      const parent = url.searchParams.get('pai') ?? '';
      return {
        ...base,
        subject: 'Re: F0 simples',
        headers: { 'In-Reply-To': parent, References: parent },
      };
    }
    case 'message-id':
      return { ...base, subject: 'F0 id', headers: { 'Message-ID': '<nosso-id@example.com>' } };
    case 'recusa':
      return { ...base, subject: '[recusa] F0' };
    default:
      return undefined;
  }
}

export default {
  async fetch(request, env) {
    if (!isAuthorized(request, env)) return new Response(null, { status: 404 });
    const url = new URL(request.url);
    if (url.pathname === '/eventos') {
      await env.DB.prepare(SCHEMA).run();
      const { results } = await env.DB.prepare(
        'SELECT * FROM send_events ORDER BY id DESC LIMIT 50',
      ).all();
      return Response.json(results);
    }
    const message = request.method === 'POST' ? buildMessage(url, env) : undefined;
    if (!message) return new Response(null, { status: 404 });
    try {
      const result = await env.EMAIL.send(message);
      await record('envio', { subject: message.subject, ...result }, env);
      return Response.json(result);
    } catch (error) {
      const failure = { code: (error as { code?: string }).code, message: String(error) };
      await record('erro', { subject: message.subject, ...failure }, env);
      return Response.json(failure, { status: 502 });
    }
  },

  // --- Pergunta 7: eventos de entrega e rejeição ---
  async queue(batch, env) {
    for (const event of batch.messages) {
      await record('evento', event.body, env);
      event.ack();
    }
  },
} satisfies ExportedHandler<Env>;
