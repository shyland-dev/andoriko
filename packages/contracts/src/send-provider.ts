import * as z from 'zod';

import './zod-config';

export const domainNameSchema = z
  .string()
  .max(253)
  .regex(/^([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,61}[a-z\d]$/);

/** As duas portas usam TLS. A 25 fica de fora: o Cloudflare não abre conexão nela. */
export const smtpPortSchema = z.literal([465, 587]);
export type SmtpPort = z.infer<typeof smtpPortSchema>;

const smtpFields = {
  host: z.string().trim().toLowerCase().pipe(domainNameSchema),
  port: smtpPortSchema,
  username: z.string().trim().min(1).max(320),
};

const sesFields = {
  /** Entra no endereço do servidor, então não aceita ponto nem barra. */
  region: z
    .string()
    .trim()
    .toLowerCase()
    .max(32)
    .regex(/^[a-z]{2}(-[a-z]+)+-\d$/),
  /** Só a chave permanente: a temporária (`ASIA`) vence em horas. */
  accessKeyId: z
    .string()
    .trim()
    .regex(/^AKIA[A-Z\d]{12,124}$/),
};

/** Por onde sai a mensagem de um domínio. A credencial nunca volta da API. */
export const sendProviderSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cloudflare') }),
  z.strictObject({ kind: z.literal('resend') }),
  z.strictObject({ kind: z.literal('ses'), ...sesFields }),
  z.strictObject({ kind: z.literal('smtp'), ...smtpFields }),
]);
export type SendProviderSettings = z.infer<typeof sendProviderSchema>;
export const sendProviderKindSchema = z.enum(['cloudflare', 'resend', 'ses', 'smtp']);
export type SendProviderKind = SendProviderSettings['kind'];

/** Só espaços nas pontas são tirados: eles vêm da cópia, e uma chave não os tem. */
const credential = z.string().trim().min(1).max(1_000);

/**
 * `PUT /api/sending-domains/:domain`. A credencial é sempre pedida de novo: se a guardada valesse
 * para outro servidor, trocar o servidor bastaria para descobri-la.
 */
export const sendProviderRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cloudflare') }),
  z.strictObject({ kind: z.literal('resend'), credential }),
  z.strictObject({ kind: z.literal('ses'), ...sesFields, credential }),
  z.strictObject({ kind: z.literal('smtp'), ...smtpFields, credential }),
]);
export type SendProviderRequest = z.infer<typeof sendProviderRequestSchema>;

export const sendingDomainSchema = z.strictObject({
  domain: z.string(),
  provider: sendProviderSchema,
});
export type SendingDomain = z.infer<typeof sendingDomainSchema>;

/** `GET /api/sending-domains`: os domínios que têm endereço na instalação. */
export const sendingDomainListSchema = z.strictObject({ domains: z.array(sendingDomainSchema) });
export type SendingDomainList = z.infer<typeof sendingDomainListSchema>;
