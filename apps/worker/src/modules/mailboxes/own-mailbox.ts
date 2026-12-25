import { mailboxIdSchema, type MailboxId } from '@andoriko/contracts';
import type { Context } from 'hono';

import { HttpError } from '../../http/errors';
import type { UserEnv } from '../auth/require-user';
import { findMailboxName } from '../export/export.repository';

export const mailboxNotFound = () => new HttpError(404, 'not_found', 'Caixa não encontrada');

/** Igual para a que não existe e para a de outra pessoa. */
export async function findOwnMailbox(
  context: Context<UserEnv>,
): Promise<{ id: MailboxId; name: string }> {
  const id = mailboxIdSchema.safeParse(context.req.param('id'));
  if (!id.success) throw mailboxNotFound();
  const name = await findMailboxName(context.env.DB, context.get('user').id, id.data);
  if (name === undefined) throw mailboxNotFound();
  return { id: id.data, name };
}
