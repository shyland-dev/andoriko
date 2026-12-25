import {
  draftAttachmentIdSchema,
  sharedFileRequestSchema,
  type DraftAttachmentId,
  type SharedFile,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { sendFile, toSafeType } from '../../http/send-file';
import { openSharedFile, readSharedFile } from './shared-files.service';

const linkNotFound = () => new HttpError(404, 'not_found', 'Link vencido ou inválido');

function readId(value: string): DraftAttachmentId {
  const id = draftAttachmentIdSchema.safeParse(value);
  if (!id.success) throw linkNotFound();
  return id.data;
}

/**
 * Únicas rotas abertas a quem não tem conta. Não usam a sessão: quem prova o acesso é o token, e
 * por isso não precisam da checagem de origem.
 */
export const sharedFileRoutes = new Hono<AppEnv>()
  .post('/:id', smallBody, async (context) => {
    const id = readId(context.req.param('id'));
    const { token } = await readJson(context, sharedFileRequestSchema);
    const { fileName, size, expiresAt } = await openSharedFile(context.env, id, token);
    return context.json({ fileName, size, expiresAt } satisfies SharedFile);
  })
  // Um formulário, para o navegador baixar direto, sem passar o arquivo pela memória da página.
  .post('/:id/download', smallBody, async (context) => {
    const id = readId(context.req.param('id'));
    const form = sharedFileRequestSchema.safeParse(await context.req.parseBody());
    if (!form.success) throw linkNotFound();
    const { file, object } = await readSharedFile(context.env, id, form.data.token);
    return sendFile(context, object, {
      fileName: file.fileName || id,
      contentType: toSafeType(file.contentType),
    });
  });
