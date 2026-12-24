import {
  CLIENT_HEADER,
  messageChangeRequestSchema,
  messageIdSchema,
  messageListQuerySchema,
  messageSearchRequestSchema,
  remoteImageRequestSchema,
  threadIdSchema,
  type MessageBody,
  type MessagePage,
} from '@andoriko/contracts';
import { parseSearch } from '@andoriko/core';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type * as z from 'zod';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { requireUser, type UserEnv } from '../auth/require-user';
import { rawKeyOf } from '../inbound/inbound.service';
import { readClientId } from '../live/client-id';
import { notifyMailboxes } from '../live/live.service';
import { changeMessages } from './message-change.repository';
import {
  canReadMessage,
  findAttachment,
  findMessageText,
  findThread,
} from './message-detail.repository';
import { attachmentKeyOf, htmlKeyOf } from './message-files';
import { listMessages } from './message-list.repository';
import { fetchRemoteImage, SAFE_IMAGES } from './remote-image';
import { distrustSender, findSender, trustSender } from './trusted-senders.repository';

/** Acima disso, a interface travaria ao montar a mensagem. O original continua disponível. */
const MAX_HTML = 2 * 1024 * 1024;

/** Até 5 mil ids por pedido. */
const changeBody = bodyLimit({
  maxSize: 256 * 1024,
  onError: () => {
    throw new HttpError(413, 'request_too_large', 'Dados grandes demais');
  },
});

/** Igual para o que não existe e para o que é de outra pessoa, para não revelar a diferença. */
const notFound = () => new HttpError(404, 'not_found', 'Mensagem não encontrada');

function parseId<T extends z.ZodType>(schema: T, value: string): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw notFound();
  return result.data;
}

/** O arquivo vem de fora: sempre baixa, e nunca abre como página no endereço do Andoriko. */
async function download(
  context: Context<UserEnv>,
  key: string,
  { fileName, contentType }: { fileName: string; contentType: string },
): Promise<Response> {
  const object = await context.env.RAW.get(key);
  if (object === null) throw notFound();
  const name = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return context.body(object.body, 200, {
    'Content-Type': contentType,
    'Content-Length': object.size.toString(),
    'Content-Disposition': `attachment; filename*=UTF-8''${name}`,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
  });
}

export const messageRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const query = messageListQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new HttpError(400, 'invalid_request', 'Dados inválidos');
    return context.json(await listMessages(context.env.DB, context.get('user').id, query.data));
  })
  .post('/search', smallBody, async (context) => {
    const { text, timeZone, ...query } = await readJson(context, messageSearchRequestSchema);
    const search = parseSearch(text, timeZone);
    if (search.terms.length + search.filters.length === 0) {
      return context.json({ messages: [], nextCursor: null } satisfies MessagePage);
    }
    const userId = context.get('user').id;
    return context.json(await listMessages(context.env.DB, userId, query, search));
  })
  .post('/changes', changeBody, async (context) => {
    const request = await readJson(context, messageChangeRequestSchema);
    const userId = context.get('user').id;
    const { result, mailboxIds } = await changeMessages(context.env.DB, userId, request);
    const client = readClientId(context.req.header(CLIENT_HEADER));
    context.executionCtx.waitUntil(notifyMailboxes(context.env, mailboxIds, client));
    return context.json(result);
  })
  .get('/:id/body', async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    const message = await findMessageText(context.env.DB, context.get('user').id, id);
    if (message === undefined) throw notFound();
    const stored = message.hasHtml ? await context.env.RAW.get(htmlKeyOf(id)) : null;
    const fits = stored !== null && stored.size <= MAX_HTML;
    if (stored !== null && !fits) await stored.body.cancel();
    return context.json({
      text: message.text,
      html: fits ? await stored.text() : null,
      isTruncated: message.isTruncated || (message.hasHtml && !fits),
    } satisfies MessageBody);
  })
  .get('/:id/attachments/:position{\\d{1,4}}', async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    const position = Number(context.req.param('position'));
    const file = await findAttachment(context.env.DB, context.get('user').id, id, position);
    if (file === undefined) throw notFound();
    const contentType = SAFE_IMAGES.includes(file.contentType)
      ? file.contentType
      : 'application/octet-stream';
    const fileName = file.fileName || `attachment-${(position + 1).toString()}`;
    return download(context, attachmentKeyOf(id, position), { fileName, contentType });
  })
  // `POST` para o endereço da imagem, que pode identificar a pessoa, não aparecer em log.
  .post('/:id/remote-image', smallBody, async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    const { url } = await readJson(context, remoteImageRequestSchema);
    if (!(await canReadMessage(context.env.DB, context.get('user').id, id))) throw notFound();
    const image = await fetchRemoteImage(url, new URL(context.req.url).host);
    if (image === undefined) throw new HttpError(502, 'image_unavailable', 'Imagem indisponível');
    return context.body(image.bytes, 200, {
      'Content-Type': image.contentType,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .put('/:id/trusted-sender', async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    const userId = context.get('user').id;
    const sender = await findSender(context.env.DB, userId, id);
    if (sender === undefined) throw notFound();
    if (sender.dmarc !== 'pass') {
      throw new HttpError(409, 'sender_not_verified', 'Remetente não verificado');
    }
    await trustSender(context.env.DB, userId, sender.address);
    return context.body(null, 204);
  })
  .delete('/:id/trusted-sender', async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    const userId = context.get('user').id;
    const sender = await findSender(context.env.DB, userId, id);
    if (sender === undefined) throw notFound();
    await distrustSender(context.env.DB, userId, sender.address);
    return context.body(null, 204);
  })
  .get('/:id/original', async (context) => {
    const id = parseId(messageIdSchema, context.req.param('id'));
    if (!(await canReadMessage(context.env.DB, context.get('user').id, id))) throw notFound();
    const file = { fileName: `${id}.eml`, contentType: 'message/rfc822' };
    return download(context, rawKeyOf(id), file);
  });

export const threadRoutes = new Hono<UserEnv>().use(requireUser).get('/:id', async (context) => {
  const id = parseId(threadIdSchema, context.req.param('id'));
  const thread = await findThread(context.env.DB, context.get('user').id, id);
  if (thread === undefined) throw notFound();
  return context.json(thread);
});
