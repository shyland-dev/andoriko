import {
  RESTORE_TOKEN_HEADER,
  restoreFileQuerySchema,
  restoreRequestSchema,
} from '@andoriko/contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { defineMiddleware } from 'hono/handler';

import type { AppEnv } from '../../app';
import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { clientOf, rejectTooManyAttempts } from '../auth/responses';
import type { Restore } from './restore.repository';
import {
  findOpenRestore,
  finishRestore,
  restoreFile,
  restorePart,
  startRestore,
} from './restore.service';

/** Bem mais do que uma parte comprimida ocupa. */
const MAX_PART = 20 * 1024 * 1024;

interface RestoreEnv extends AppEnv {
  Variables: AppEnv['Variables'] & { restore: Restore };
}

const requireRestore = defineMiddleware<RestoreEnv>(async (context, next) => {
  const restore = await findOpenRestore(context.env, context.req.header(RESTORE_TOKEN_HEADER));
  if (restore === undefined) throw new HttpError(401, 'restore_closed', 'Nada a restaurar');
  context.set('restore', restore);
  await next();
});

function readBody(body: ReadableStream | null): ReadableStream {
  if (body === null) throw new HttpError(400, 'invalid_request', 'Sem conteúdo');
  return body;
}

/** Usadas só pela CLI, em uma instalação sem nenhuma conta. */
export const restoreRoutes = new Hono<RestoreEnv>()
  .post('/', smallBody, async (context) => {
    const request = await readJson(context, restoreRequestSchema);
    const { setupCode } = context.get('config');
    const { address } = clientOf(context);
    const result = await startRestore(context.env, request, setupCode, address);
    switch (result.outcome) {
      case 'started':
        return context.json({ token: result.token });
      case 'too_many_attempts':
        return rejectTooManyAttempts(context, result);
      case 'invalid_code':
        throw new HttpError(403, 'invalid_setup_code', 'Código de configuração inválido');
      case 'incompatible':
        throw new HttpError(409, 'backup_incompatible', 'O backup é de outra versão');
      case 'not_empty':
        throw new HttpError(409, 'installation_not_empty', 'A instalação já tem dados');
    }
  })
  .use('/*', requireRestore)
  .put('/parts', bodyLimit({ maxSize: MAX_PART }), async (context) => {
    if (!(await restorePart(context.env, readBody(context.req.raw.body)))) {
      throw new HttpError(400, 'invalid_part', 'Parte inválida');
    }
    return context.body(null, 204);
  })
  .put('/files', async (context) => {
    const query = restoreFileQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new HttpError(400, 'invalid_request', 'Parâmetros inválidos');
    const { key, md5 } = query.data;
    await restoreFile(context.env, key, md5, readBody(context.req.raw.body));
    return context.body(null, 204);
  })
  .post('/finish', async (context) => {
    const result = await finishRestore(context.env, context.get('restore'));
    if (result === undefined) throw new HttpError(409, 'files_missing', 'Faltam arquivos');
    return context.json(result);
  });
