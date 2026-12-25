import {
  CLIENT_HEADER,
  draftAttachmentCopySchema,
  draftAttachmentIdSchema,
  draftAttachmentQuerySchema,
  draftIdSchema,
  draftSaveRequestSchema,
  draftSendRequestSchema,
  FILE_NAME_HEADER,
  MAX_ATTACHMENTS_SIZE,
  MAX_SHARED_FILE_SIZE,
  type DraftAttachmentId,
  type DraftAttachmentList,
  type DraftId,
  type DraftSaveResult,
  type DraftSendResult,
} from '@andoriko/contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { HttpError } from '../../http/errors';
import { sendFile, toSafeType } from '../../http/send-file';
import { readJson, smallBody } from '../../http/json';
import { requireUser, type UserEnv } from '../auth/require-user';
import { readClientId } from '../live/client-id';
import {
  attachFile,
  attachmentNotFound,
  copyFiles,
  detachFile,
  draftNotFound,
  readAttachment,
  readDraft,
  readDrafts,
  removeDraft,
  saveDraft,
  sendDraft,
  shareFile,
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

function readAttachmentId(value: string): DraftAttachmentId {
  const id = draftAttachmentIdSchema.safeParse(value);
  if (!id.success) throw attachmentNotFound();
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
    const request = await readJson(context, draftSendRequestSchema);
    const messageId = await sendDraft(context.env, context.get('user'), id, request);
    return context.json({ messageId } satisfies DraftSendResult, 202);
  })
  .post('/:id/attachments', smallBody, async (context) => {
    const id = readId(context.req.param('id'));
    const { from } = await readJson(context, draftAttachmentCopySchema);
    const attachments = await copyFiles(context.env, context.get('user').id, from, id);
    return context.json({ attachments } satisfies DraftAttachmentList);
  })
  .get('/:id/attachments/:attachmentId', async (context) => {
    const id = readId(context.req.param('id'));
    const attachmentId = readAttachmentId(context.req.param('attachmentId'));
    const { id: userId } = context.get('user');
    const { attachment, file } = await readAttachment(context.env, userId, id, attachmentId);
    return sendFile(context, file, {
      fileName: attachment.fileName || attachment.id,
      contentType: toSafeType(attachment.contentType),
    });
  })
  .put(
    '/:id/attachments/:attachmentId',
    limit(MAX_ATTACHMENTS_SIZE, 'attachments_too_large'),
    async (context) => {
      const id = readId(context.req.param('id'));
      const query = draftAttachmentQuerySchema.safeParse(context.req.query());
      if (!query.success) throw new HttpError(400, 'invalid_request', 'Dados inválidos');
      const file = {
        id: readAttachmentId(context.req.param('attachmentId')),
        isInline: query.data.inline === 'true',
        fileName: readFileName(context.req.header(FILE_NAME_HEADER)),
        contentType: readContentType(context.req.header('Content-Type')),
      };
      const content = await context.req.arrayBuffer();
      const { id: userId } = context.get('user');
      return context.json(await attachFile(context.env, userId, id, file, content), 201);
    },
  )
  .put('/:id/shared-files/:attachmentId', async (context) => {
    const id = readId(context.req.param('id'));
    const file = {
      id: readAttachmentId(context.req.param('attachmentId')),
      fileName: readFileName(context.req.header(FILE_NAME_HEADER)),
      contentType: readContentType(context.req.header('Content-Type')),
    };
    const { body } = context.req.raw;
    const size = Number(context.req.header('Content-Length'));
    // O R2 só recebe um arquivo direto do pedido se souber o tamanho antes.
    if (body === null || !Number.isSafeInteger(size) || size <= 0) {
      throw new HttpError(411, 'length_required', 'Falta o tamanho do arquivo');
    }
    if (size > MAX_SHARED_FILE_SIZE) {
      throw new HttpError(413, 'attachments_too_large', 'O arquivo passa do limite');
    }
    const { id: userId } = context.get('user');
    const content = body.pipeThrough(new FixedLengthStream(size));
    return context.json(await shareFile(context.env, userId, id, file, content), 201);
  })
  .delete('/:id/attachments/:attachmentId', async (context) => {
    const id = readId(context.req.param('id'));
    const attachmentId = readAttachmentId(context.req.param('attachmentId'));
    await detachFile(context.env, context.get('user').id, id, attachmentId);
    return context.body(null, 204);
  });
