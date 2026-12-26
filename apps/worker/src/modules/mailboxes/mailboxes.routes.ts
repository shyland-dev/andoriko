import {
  importQuerySchema,
  MAX_IMPORT_SIZE,
  mailboxIdSchema,
  retentionRequestSchema,
  signatureRequestSchema,
  spamLevelRequestSchema,
  type ImportResult,
  type MailboxList,
  type RetentionPreview,
} from '@andoriko/contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { attachmentHeader } from '../../http/send-file';
import { requireConfirmedIdentity, requireUser, type UserEnv } from '../auth/require-user';
import { streamMailbox } from '../export/export-mailbox';
import { recordExport } from '../export/export.repository';
import { filterRoutes } from '../filters/filters.routes';
import { importMessage } from '../import/import-message';
import { recordImport } from '../import/import.repository';
import { countExpired, saveRetention } from '../retention/retention.repository';
import { saveSpamLevel } from '../spam/spam.repository';
import { listMailboxes, updateSignature } from './mailboxes.repository';
import { findOwnMailbox, mailboxNotFound } from './own-mailbox';

const importBody = bodyLimit({
  maxSize: MAX_IMPORT_SIZE,
  onError: () => {
    throw new HttpError(413, 'request_too_large', 'Mensagem grande demais');
  },
});

export const mailboxRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .route('/:id', filterRoutes)
  .get('/', async (context) => {
    const mailboxes = await listMailboxes(context.env.DB, context.get('user').id);
    return context.json({ mailboxes } satisfies MailboxList);
  })
  .put('/:id/signature', smallBody, async (context) => {
    const id = mailboxIdSchema.safeParse(context.req.param('id'));
    if (!id.success) throw mailboxNotFound();
    const { signature } = await readJson(context, signatureRequestSchema);
    const userId = context.get('user').id;
    if (!(await updateSignature(context.env.DB, userId, id.data, signature)))
      throw mailboxNotFound();
    return context.body(null, 204);
  })
  // Vale para todos os que acessam a caixa: por isso fica em Atividades.
  .put('/:id/spam-level', smallBody, async (context) => {
    const mailbox = await findOwnMailbox(context);
    const { level } = await readJson(context, spamLevelRequestSchema);
    await saveSpamLevel(context.env.DB, context.get('user'), mailbox, level);
    return context.body(null, 204);
  })
  .post('/:id/retention-preview', smallBody, async (context) => {
    const { id } = await findOwnMailbox(context);
    const request = await readJson(context, retentionRequestSchema);
    const count = await countExpired(context.env.DB, id, request, Date.now());
    return context.json({ count } satisfies RetentionPreview);
  })
  .put('/:id/retention', smallBody, async (context) => {
    const mailbox = await findOwnMailbox(context);
    const request = await readJson(context, retentionRequestSchema);
    await saveRetention(context.env.DB, context.get('user'), mailbox, request);
    return context.body(null, 204);
  })
  // Só registra o começo: a tela lê o arquivo e envia uma mensagem por vez.
  .post('/:id/imports', async (context) => {
    const { name } = await findOwnMailbox(context);
    await recordImport(context.env.DB, context.get('user'), name);
    return context.body(null, 204);
  })
  .post('/:id/messages', importBody, async (context) => {
    const { id } = await findOwnMailbox(context);
    const query = importQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new HttpError(400, 'invalid_request', 'Dados inválidos');
    const bytes = await context.req.arrayBuffer();
    const outcome = await importMessage(context.env, id, bytes, query.data.folder);
    if (outcome === undefined) {
      throw new HttpError(422, 'message_unreadable', 'A mensagem não pode ser lida');
    }
    return context.json({ outcome } satisfies ImportResult);
  })
  // Leva a caixa inteira de uma vez: uma tela esquecida aberta não basta.
  .use('/:id/export', requireConfirmedIdentity)
  // O navegador baixa por um link, que não sabe pedir a identidade: a tela confere antes por aqui.
  .post('/:id/export', async (context) => {
    await findOwnMailbox(context);
    return context.body(null, 204);
  })
  .get('/:id/export', async (context) => {
    const { id, name } = await findOwnMailbox(context);
    const user = context.get('user');
    await recordExport(context.env.DB, user, name);
    const { body, finished } = streamMailbox(context.env, user.id, id);
    context.executionCtx.waitUntil(finished);
    const day = new Date().toISOString().slice(0, 10);
    return context.body(body, 200, {
      'Content-Type': 'application/mbox',
      'Content-Disposition': attachmentHeader(`${name.replace(/[/\\:]/g, '-')} ${day}.mbox`),
      'X-Content-Type-Options': 'nosniff',
    });
  });
