import * as z from 'zod';

import { userIdSchema } from './auth';
import { mailboxIdSchema } from './mailbox';
import { pictureIdSchema } from './picture';
import { domainNameSchema } from './send-provider';
import './zod-config';

/** Dias entre excluir uma caixa e as mensagens dela serem apagadas. */
export const MAILBOX_DELETION_DAYS = 30;

const mailboxNameSchema = z.string().trim().min(1).max(80);

export const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1);

/** Sem `+`: `nome+etiqueta@` já chega à caixa de `nome@`. */
export const mailboxAddressSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .refine(
    (address) => !address.includes('+') && domainNameSchema.safeParse(domainOf(address)).success,
  );

export const managedMailboxSchema = z.strictObject({
  id: mailboxIdSchema,
  name: z.string(),
  picture: pictureIdSchema.nullable(),
  addresses: z.array(z.string()),
  members: z.array(z.strictObject({ id: userIdSchema, name: z.string() })),
  /** Com data, a caixa está fechada: ninguém a abre, e ela recusa e-mail. */
  deletesAt: z.int().nullable(),
});
export type ManagedMailbox = z.infer<typeof managedMailboxSchema>;

/** `GET /api/managed-mailboxes`: todas as caixas, sem nada das mensagens. */
export const managedMailboxListSchema = z.strictObject({
  mailboxes: z.array(managedMailboxSchema),
});
export type ManagedMailboxList = z.infer<typeof managedMailboxListSchema>;

/** `POST /api/managed-mailboxes` e `PUT /api/managed-mailboxes/:id/name` */
export const mailboxNameRequestSchema = z.strictObject({ name: mailboxNameSchema });
export const mailboxCreatedSchema = z.strictObject({ id: mailboxIdSchema });
export type MailboxCreated = z.infer<typeof mailboxCreatedSchema>;

/** `POST /api/managed-mailboxes/:id/addresses` */
export const mailboxAddressRequestSchema = z.strictObject({ address: mailboxAddressSchema });

/**
 * `receiving_off`: o domínio não recebe pelo Cloudflare. `elsewhere`: as mensagens vão para outro
 * lugar, e só o dono muda isso. `unknown`: não há token que alcance o domínio, ou o Cloudflare falhou.
 */
export const addressRouteSchema = z.enum(['ready', 'receiving_off', 'elsewhere', 'unknown']);
export type AddressRoute = z.infer<typeof addressRouteSchema>;
export const addressAddedSchema = z.strictObject({ route: addressRouteSchema });
export type AddressAdded = z.infer<typeof addressAddedSchema>;

/** `PUT /api/managed-mailboxes/:id/status`: `active` traz de volta. */
export const mailboxStatusSchema = z.enum(['active', 'deleting']);
export type MailboxStatus = z.infer<typeof mailboxStatusSchema>;
export const mailboxStatusRequestSchema = z.strictObject({ status: mailboxStatusSchema });
