import {
  hasRole,
  mailboxAddressRequestSchema,
  mailboxIdSchema,
  mailboxNameRequestSchema,
  mailboxStatusRequestSchema,
  userIdSchema,
  type AddressAdded,
  type MailboxCreated,
  type ManagedMailboxList,
  type Person,
  type PictureSaved,
} from '@andoriko/contracts';
import { Hono, type Context } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { newId } from '../../ids';
import {
  requireConfirmedIdentity,
  requireRole,
  requireUser,
  type UserEnv,
} from '../auth/require-user';
import { routeNewAddress } from '../domains/change-routes';
import { notifyMailboxes, notifyUser } from '../live/live.service';
import { findPerson } from '../people/people.repository';
import { changeMailboxPicture } from '../pictures/pictures.repository';
import { pictureBody, receivePicture } from '../pictures/pictures.service';
import {
  changeMember,
  closeMailbox,
  deleteAddress,
  findMailbox,
  insertAddress,
  insertMailbox,
  isKnownDomain,
  listManagedMailboxes,
  renameMailbox,
  reopenMailbox,
  type StoredMailbox,
} from './managed-mailboxes.repository';

async function readAnyMailbox(context: Context<UserEnv>): Promise<StoredMailbox> {
  const id = mailboxIdSchema.safeParse(context.req.param('id'));
  const mailbox = id.success ? await findMailbox(context.env.DB, id.data) : undefined;
  if (mailbox === undefined) throw new HttpError(404, 'not_found', 'Caixa não encontrada');
  return mailbox;
}

/** Uma caixa em exclusão só pode ser trazida de volta. */
async function readMailbox(context: Context<UserEnv>): Promise<StoredMailbox> {
  const mailbox = await readAnyMailbox(context);
  if (mailbox.deletesAt !== null) {
    throw new HttpError(409, 'mailbox_closed', 'Esta caixa está em exclusão');
  }
  return mailbox;
}

async function readPerson(context: Context<UserEnv>): Promise<Person> {
  const id = userIdSchema.safeParse(context.req.param('userId'));
  const person = id.success ? await findPerson(context.env.DB, id.data) : undefined;
  if (person === undefined) throw new HttpError(404, 'not_found', 'Pessoa não encontrada');
  return person;
}

/**
 * Caixas, endereços e quem acessa cada uma. Administrar não lê mensagem: para isso, a pessoa precisa
 * se incluir na caixa, e isso fica no registro de atividades.
 */
export const managedMailboxRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) => {
    const mailboxes = await listManagedMailboxes(context.env.DB);
    return context.json({ mailboxes } satisfies ManagedMailboxList);
  })
  .post('/', requireConfirmedIdentity, smallBody, async (context) => {
    const { name } = await readJson(context, mailboxNameRequestSchema);
    const id = mailboxIdSchema.parse(newId());
    await insertMailbox(context.env.DB, context.get('user'), id, name);
    return context.json({ id } satisfies MailboxCreated, 201);
  })
  .put('/:id/name', requireConfirmedIdentity, smallBody, async (context) => {
    const { name } = await readJson(context, mailboxNameRequestSchema);
    const mailbox = await readMailbox(context);
    await renameMailbox(context.env.DB, context.get('user'), mailbox, name);
    await notifyMailboxes(context.env, [mailbox.id]);
    return context.body(null, 204);
  })
  .put('/:id/picture', requireConfirmedIdentity, pictureBody, async (context) => {
    const mailbox = await readMailbox(context);
    const picture = await receivePicture(context, (next) =>
      changeMailboxPicture(context.env.DB, context.get('user'), mailbox, next),
    );
    await notifyMailboxes(context.env, [mailbox.id]);
    return context.json({ picture } satisfies PictureSaved);
  })
  .delete('/:id/picture', requireConfirmedIdentity, async (context) => {
    const mailbox = await readMailbox(context);
    await changeMailboxPicture(context.env.DB, context.get('user'), mailbox, null);
    await notifyMailboxes(context.env, [mailbox.id]);
    return context.body(null, 204);
  })
  .put('/:id/status', requireConfirmedIdentity, smallBody, async (context) => {
    const { status } = await readJson(context, mailboxStatusRequestSchema);
    const mailbox = await readAnyMailbox(context);
    const isClosed = mailbox.deletesAt !== null;
    if (isClosed === (status === 'deleting')) return context.body(null, 204);
    const actor = context.get('user');
    if (status === 'deleting' && !(await closeMailbox(context.env.DB, actor, mailbox))) {
      throw new HttpError(409, 'mailbox_has_scheduled', 'Há mensagens que ainda vão sair');
    }
    if (status === 'active' && !(await reopenMailbox(context.env.DB, actor, mailbox))) {
      throw new HttpError(404, 'not_found', 'O prazo desta caixa acabou');
    }
    await notifyMailboxes(context.env, [mailbox.id]);
    return context.body(null, 204);
  })
  .post('/:id/addresses', requireConfirmedIdentity, smallBody, async (context) => {
    const { address } = await readJson(context, mailboxAddressRequestSchema);
    const mailbox = await readMailbox(context);
    const actor = context.get('user');
    // Domínio novo é com o dono. O admin usa os que a instalação já tem.
    if (!hasRole(actor, 'owner') && !(await isKnownDomain(context.env.DB, address))) {
      throw new HttpError(403, 'domain_unknown', 'Só o dono usa um domínio novo');
    }
    if (!(await insertAddress(context.env.DB, actor, mailbox, address))) {
      throw new HttpError(409, 'address_taken', 'Este endereço já é de uma caixa');
    }
    await notifyMailboxes(context.env, [mailbox.id]);
    // O banco vem antes: com a regra ativa e o endereço desconhecido, a mensagem seria recusada.
    const route = await routeNewAddress(context.env, actor, address);
    return context.json({ route } satisfies AddressAdded);
  })
  .delete('/:id/addresses/:address', requireConfirmedIdentity, async (context) => {
    const mailbox = await readMailbox(context);
    const address = context.req.param('address');
    await deleteAddress(context.env.DB, context.get('user'), mailbox, address);
    await notifyMailboxes(context.env, [mailbox.id]);
    return context.body(null, 204);
  })
  .put('/:id/members/:userId', requireConfirmedIdentity, async (context) => {
    const [mailbox, person] = await Promise.all([readMailbox(context), readPerson(context)]);
    if (person.status !== 'active') {
      throw new HttpError(409, 'person_inactive', 'Esta conta está desativada');
    }
    await changeMember(context.env.DB, context.get('user'), mailbox, person, true);
    await notifyUser(context.env, person.id);
    return context.body(null, 204);
  })
  .delete('/:id/members/:userId', requireConfirmedIdentity, async (context) => {
    const [mailbox, person] = await Promise.all([readMailbox(context), readPerson(context)]);
    await changeMember(context.env.DB, context.get('user'), mailbox, person, false);
    await notifyUser(context.env, person.id);
    return context.body(null, 204);
  });
