import {
  canManagePerson,
  canManageRole,
  inviteIdSchema,
  inviteRequestSchema,
  roleChangeSchema,
  statusChangeSchema,
  userIdSchema,
  type People,
  type Person,
} from '@andoriko/contracts';
import { Hono, type Context } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import {
  requireConfirmedIdentity,
  requireRole,
  requireUser,
  roleRequired,
  type UserEnv,
} from '../auth/require-user';
import { notifyUser } from '../live/live.service';
import { deleteInvite, findInvite, listInvites } from './invites.repository';
import { createInvite } from './invites.service';
import { changeRole, changeStatus, findPerson, listPeople } from './people.repository';

/** A pessoa do endereço, se quem pede pode cuidar dela. */
async function readPerson(context: Context<UserEnv>): Promise<Person> {
  const id = userIdSchema.safeParse(context.req.param('id'));
  const person = id.success ? await findPerson(context.env.DB, id.data) : undefined;
  if (person === undefined) throw new HttpError(404, 'not_found', 'Pessoa não encontrada');
  if (!canManagePerson(context.get('user'), person)) throw roleRequired();
  return person;
}

const changedMeanwhile = () =>
  new HttpError(409, 'person_changed', 'Esta conta mudou. Atualize a lista e tente de novo');

/** Pessoas da instalação e convites. Nada aqui dá acesso a caixa ou mensagem. */
export const peopleRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('admin'))
  .get('/', async (context) => {
    const [people, invites] = await Promise.all([
      listPeople(context.env.DB),
      listInvites(context.env.DB, Date.now()),
    ]);
    return context.json({ people, invites } satisfies People);
  })
  .put('/:id/role', requireConfirmedIdentity, smallBody, async (context) => {
    const { role } = await readJson(context, roleChangeSchema);
    const person = await readPerson(context);
    const actor = context.get('user');
    if (!canManageRole(actor, role)) throw roleRequired();
    if (role !== person.role && !(await changeRole(context.env.DB, actor, person, role))) {
      throw changedMeanwhile();
    }
    return context.body(null, 204);
  })
  .put('/:id/status', requireConfirmedIdentity, smallBody, async (context) => {
    const { status } = await readJson(context, statusChangeSchema);
    const person = await readPerson(context);
    if (status === person.status) return context.body(null, 204);
    if (!(await changeStatus(context.env.DB, context.get('user'), person, status))) {
      throw changedMeanwhile();
    }
    // As telas abertas leem de novo, descobrem que a sessão acabou e voltam à entrada.
    await notifyUser(context.env, person.id);
    return context.body(null, 204);
  })
  .post('/invites', requireConfirmedIdentity, smallBody, async (context) => {
    const request = await readJson(context, inviteRequestSchema);
    const actor = context.get('user');
    if (!canManageRole(actor, request.role)) throw roleRequired();
    return context.json(await createInvite(context.env.DB, actor, request), 201);
  })
  .delete('/invites/:id', requireConfirmedIdentity, async (context) => {
    const id = inviteIdSchema.safeParse(context.req.param('id'));
    const invite = id.success ? await findInvite(context.env.DB, id.data) : undefined;
    if (invite === undefined) throw new HttpError(404, 'not_found', 'Convite não encontrado');
    const actor = context.get('user');
    if (!canManageRole(actor, invite.role)) throw roleRequired();
    await deleteInvite(context.env.DB, actor, invite);
    return context.body(null, 204);
  });
