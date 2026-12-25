import {
  CLIENT_HEADER,
  draftAttachmentIdSchema,
  draftIdSchema,
  draftSaveRequestSchema,
  draftSendRequestSchema,
  FILE_NAME_HEADER,
  MAX_ATTACHMENTS_SIZE,
  type DraftId,
  type DraftSaveResult,
  type DraftSendResult,
} from '@andoriko/contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { requireUser, type UserEnv } from '../auth/require-user';
import { readClientId } from '../live/client-id';
import {
  attachFile,
  detachFile,
  draftNotFound,
  readDraft,
  readDrafts,
  removeDraft,
  saveDraft,
  sendDraft,
} from './drafts.service';

const MAX_FILE_NAME = 255;
const MEDIA_TYPE = /^[\w!#$&^.+-]{1,100}\/[\w!#$&^.+-]{1,100}$/;

const limit = (maxSize: number, code: string) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw new HttpError(413, code, 'Dados grandes demais');
    },
  });

function readId(value: string): DraftId {
  const id = draftIdSchema.safeParse(value);
  if (!id.success) throw draftNotFound();
  return id.data;
}

/** O nome vai para um cabeçalho da mensagem: não pode ter caractere de controle. */
function readFileName(value = ''): string {
  try {
    const name = decodeURIComponent(value).replace(/\p{Cc}/gu, '');
    if (name.length <= MAX_FILE_NAME) return name;
  } catch {
    // Codificação inválida.
  }
  throw new HttpError(400, 'invalid_request', 'Nome de arquivo inválido');
}

/** Sem os parâmetros, que a mensagem não usa. */
function readContentType(value = ''): string {
  const type = value.split(';')[0]?.trim().toLowerCase() ?? '';
  return MEDIA_TYPE.test(type) ? type : 'application/octet-stream';
}

export const draftRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => context.json(await readDrafts(context.env, context.get('user').id)))
  .get('/:id', async (context) => {
    const id = readId(context.req.param('id'));
    return context.json(await readDraft(context.env, context.get('user').id, id));
  })
  .put('/:id', limit(3 * 1024 * 1024, 'request_too_large'), async (context) => {
    const id = readId(context.req.param('id'));
    const request = await readJson(context, draftSaveRequestSchema);
    const client = readClientId(context.req.header(CLIENT_HEADER));
    const revision = await saveDraft(context.env, context.get('user').id, id, request, client);
    return context.json({ revision } satisfies DraftSaveResult);
  })
  .delete('/:id', async (context) => {
    const id = readId(context.req.param('id'));
    const client = readClientId(context.req.header(CLIENT_HEADER));
    await removeDraft(context.env, context.get('user').id, id, client);
    return context.body(null, 204);
  })
  .post('/:id/send', smallBody, async (context) => {
    const id = readId(context.req.param('id'));
    const { revision } = await readJson(context, draftSendRequestSchema);
    const messageId = await sendDraft(context.env, context.get('user'), id, revision);
    return context.json({ messageId } satisfies DraftSendResult, 202);
  })
  .post(
    '/:id/attachments',
    limit(MAX_ATTACHMENTS_SIZE, 'attachments_too_large'),
    async (context) => {
      const id = readId(context.req.param('id'));
      const file = {
        fileName: readFileName(context.req.header(FILE_NAME_HEADER)),
        contentType: readContentType(context.req.header('Content-Type')),
      };
      const content = await context.req.arrayBuffer();
      const { id: userId } = context.get('user');
      return context.json(await attachFile(context.env, userId, id, file, content), 201);
    },
  )
  .delete('/:id/attachments/:attachmentId', async (context) => {
    const id = readId(context.req.param('id'));
    const attachmentId = draftAttachmentIdSchema.safeParse(context.req.param('attachmentId'));
    if (!attachmentId.success) throw new HttpError(404, 'not_found', 'Anexo não encontrado');
    await detachFile(context.env, context.get('user').id, id, attachmentId.data);
    return context.body(null, 204);
  });
