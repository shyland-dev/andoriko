import * as z from 'zod';

import { mailboxAddressSchema } from './managed-mailbox';
import { domainNameSchema, sendProviderKindSchema } from './send-provider';
import './zod-config';

/**
 * As permissões do token do Cloudflare, pelo id de cada uma. Todas são limitadas aos domínios
 * escolhidos ao criá-lo. A de envio fica de fora: ela só existe para a conta inteira.
 */
export const CLOUDFLARE_PERMISSIONS = [
  { name: 'Zone Read', key: 'c8fed203ed3043cba015a93ad1616f1f', type: 'read' },
  { name: 'Zone Settings Write', key: '3030687196b94b638145a3953da2b699', type: 'edit' },
  { name: 'Email Routing Rules Write', key: '79b3ec0d10ce4148a8f8bdc0cc5f97f2', type: 'edit' },
] as const;

/** Regras de endereço que o Cloudflare aceita em cada domínio. */
export const MAX_ROUTING_RULES = 200;

/** `PUT /api/cloudflare-token`. Só os caracteres de um token, porque ele vai em um cabeçalho. */
export const cloudflareTokenRequestSchema = z.strictObject({
  token: z
    .string()
    .trim()
    .regex(/^[\w-]{20,200}$/),
});

/**
 * `refused`: o Cloudflare não o aceita mais. `unreadable`: a chave que o cifrou mudou.
 * `unreachable`: o Cloudflare não respondeu, e não se sabe se ele vale.
 */
export const cloudflareTokenStateSchema = z.enum([
  'missing',
  'active',
  'refused',
  'unreadable',
  'unreachable',
]);
export type CloudflareTokenState = z.infer<typeof cloudflareTokenStateSchema>;

export const domainSummarySchema = z.strictObject({
  domain: z.string(),
  /** `out_of_reach`: tem endereço aqui, mas o token não o alcança. */
  status: z.enum(['active', 'inactive', 'out_of_reach']),
  /** Endereços do Andoriko nele. */
  addresses: z.int(),
});
export type DomainSummary = z.infer<typeof domainSummarySchema>;

/** `GET /api/domains` */
export const domainListSchema = z.strictObject({
  token: cloudflareTokenStateSchema,
  domains: z.array(domainSummarySchema),
});
export type DomainList = z.infer<typeof domainListSchema>;

/** Para onde vai o e-mail de um endereço. `name` é o Worker ou os endereços de destino. */
export const mailRouteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('andoriko') }),
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('drop') }),
  z.strictObject({ kind: z.enum(['worker', 'forward']), name: z.string() }),
]);
export type MailRoute = z.infer<typeof mailRouteSchema>;

export const dmarcPolicySchema = z.enum(['missing', 'none', 'quarantine', 'reject']);

/** O domínio ou um subdomínio dele que tem endereço. */
export const mailHostSchema = z.strictObject({
  host: z.string(),
  /** O MX público aponta para o Cloudflare. */
  receives: z.boolean(),
  provider: sendProviderKindSchema,
  /** Os registros de envio do Cloudflare estão publicados. Vazio se ele envia por outro provedor. */
  canSend: z.boolean().nullable(),
  dmarc: dmarcPolicySchema,
});
export type MailHost = z.infer<typeof mailHostSchema>;

/** `GET /api/domains/:domain`: só lê, nada muda no Cloudflare. */
export const domainDiagnosisSchema = z.strictObject({
  domain: domainNameSchema,
  isActive: z.boolean(),
  routing: z.enum(['ready', 'disabled', 'misconfigured']),
  /** `nome+etiqueta@` chega a `nome@`. */
  subaddressing: z.boolean(),
  catchAll: mailRouteSchema,
  rules: z.int(),
  addresses: z.array(
    z.strictObject({
      address: z.string(),
      route: mailRouteSchema,
      /** Não tem regra própria: vale o catch-all. */
      isCatchAll: z.boolean(),
    }),
  ),
  /** Têm regra para o Andoriko, mas não existem nele: quem escreve recebe uma recusa. */
  unknownAddresses: z.array(z.string()),
  hosts: z.array(mailHostSchema),
});
export type DomainDiagnosis = z.infer<typeof domainDiagnosisSchema>;

/** Registro que o Cloudflare cria no DNS para receber. */
export const receivingRecordSchema = z.strictObject({
  type: z.enum(['MX', 'TXT']),
  name: z.string(),
  content: z.string(),
  /** Só o MX tem. */
  priority: z.int().nullable(),
  exists: z.boolean(),
});
export type ReceivingRecord = z.infer<typeof receivingRecordSchema>;

/** O que impede de ligar o recebimento, e o token não resolve. */
export const receivingBlockerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('inactive') }),
  /** O subdomínio só recebe depois do domínio. */
  z.strictObject({ kind: z.literal('domain_first') }),
  /** Outro serviço recebe hoje. O Cloudflare recusa enquanto os registros dele existirem. */
  z.strictObject({ kind: z.literal('other_servers'), servers: z.array(z.string()) }),
  /** Um domínio só pode ter um SPF. Criar outro invalidaria os dois. */
  z.strictObject({ kind: z.literal('other_spf'), record: z.string() }),
]);
export type ReceivingBlocker = z.infer<typeof receivingBlockerSchema>;

/** `GET /api/domains/:domain/receiving?host=`: a prévia. Só lê. */
export const receivingPlanSchema = z.strictObject({
  host: domainNameSchema,
  /** Já recebe: não há nada a mudar. */
  isReady: z.boolean(),
  records: z.array(receivingRecordSchema),
  blockers: z.array(receivingBlockerSchema),
  /** Identifica esta prévia. Muda se o que vai ser feito mudar. */
  version: z.string(),
});
export type ReceivingPlan = z.infer<typeof receivingPlanSchema>;

/** `POST /api/domains/:domain/receiving`: faz só o que a prévia mostrou. */
export const receivingRequestSchema = z.strictObject({
  host: domainNameSchema,
  version: z.string().max(100),
});
export type ReceivingRequest = z.infer<typeof receivingRequestSchema>;

/** `POST /api/domains/:domain/route`: leva ao Andoriko um endereço de uma caixa ou a regra geral. */
export const routeRequestSchema = z.strictObject({
  /** Vazio para a regra geral. */
  address: mailboxAddressSchema.nullable(),
  /** Para onde vai hoje, como a pessoa viu. Se já for outro lugar, nada muda. */
  from: mailRouteSchema,
});
export type RouteRequest = z.infer<typeof routeRequestSchema>;

/** `PUT /api/domains/:domain/subaddressing` */
export const subaddressingRequestSchema = z.strictObject({ isOn: z.boolean() });
