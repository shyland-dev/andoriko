import * as z from 'zod';

import { newAccountFields, roleSchema, userSchema, type Role, type User } from './auth';
import './zod-config';

/** Dias entre excluir uma pessoa e ela sair de vez. Até lá, dá para restaurar. */
export const PERSON_DELETION_DAYS = 30;
export const INVITE_DAYS = 7;

/** `deleting`: já não entra, e sai de vez quando o prazo acabar. */
export const personStatusSchema = z.enum(['active', 'disabled', 'deleting']);
export type PersonStatus = z.infer<typeof personStatusSchema>;

export const personSchema = userSchema.extend({
  status: personStatusSchema,
  /** Só em `deleting`. */
  deletesAt: z.int().nullable(),
});
export type Person = z.infer<typeof personSchema>;

export const inviteIdSchema = z.uuid({ version: 'v7' }).brand<'InviteId'>();
export type InviteId = z.infer<typeof inviteIdSchema>;

/** Um link de convite nunca cria um dono: quem o receber por engano teria a instalação toda. */
export const invitedRoleSchema = roleSchema.extract(['member', 'admin']);
export type InvitedRole = z.infer<typeof invitedRoleSchema>;

export const inviteSchema = z.strictObject({
  id: inviteIdSchema,
  name: z.string(),
  role: invitedRoleSchema,
  expiresAt: z.int(),
});
export type Invite = z.infer<typeof inviteSchema>;

/** `GET /api/people` */
export const peopleSchema = z.strictObject({
  people: z.array(personSchema),
  invites: z.array(inviteSchema),
});
export type People = z.infer<typeof peopleSchema>;

/** `PUT /api/people/:id/role` */
export const roleChangeSchema = z.strictObject({ role: roleSchema });
/** `PUT /api/people/:id/status`: `active` reativa e restaura. */
export const statusChangeSchema = z.strictObject({ status: personStatusSchema });

/** `POST /api/people/invites` */
export const inviteRequestSchema = z.strictObject({
  name: newAccountFields.name,
  role: invitedRoleSchema,
});
export type InviteRequest = z.infer<typeof inviteRequestSchema>;

/** O token só aparece aqui, uma vez. O link é `/invite#token`. */
export const inviteCreatedSchema = z.strictObject({ invite: inviteSchema, token: z.string() });
export type InviteCreated = z.infer<typeof inviteCreatedSchema>;

const inviteTokenSchema = z.string().regex(/^[\w-]{43}$/);

/** `POST /api/invitation`: o que mostrar a quem abriu o link. Não gasta o convite. */
export const invitationRequestSchema = z.strictObject({ token: inviteTokenSchema });
export const invitationSchema = z.strictObject({ name: z.string() });
export type Invitation = z.infer<typeof invitationSchema>;

/** `POST /api/invitation/accept`: cria a conta e gasta o convite. */
export const invitationAcceptSchema = z.strictObject({
  token: inviteTokenSchema,
  ...newAccountFields,
});
export type InvitationAccept = z.infer<typeof invitationAcceptSchema>;

/**
 * O dono cuida de todos. O admin, só de quem tem papel menor: assim ele não vira dono nem tira
 * outro admin. Ninguém muda a própria conta por aqui, e por isso sempre sobra um dono.
 */
export function canManageRole(actor: Pick<User, 'role'>, role: Role): boolean {
  return actor.role === 'owner' || (actor.role === 'admin' && role === 'member');
}

export const canManagePerson = (actor: Pick<User, 'id' | 'role'>, person: User): boolean =>
  actor.id !== person.id && canManageRole(actor, person.role);
