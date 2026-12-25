import * as z from 'zod';

import './zod-config';

export const pushLocaleSchema = z.enum(['pt-BR', 'en']);
export type PushLocale = z.infer<typeof pushLocaleSchema>;

/**
 * Os serviços dos navegadores. O servidor faz um pedido ao endereço que recebe: sem esta lista, ele
 * serviria para alcançar qualquer outro.
 */
const PUSH_HOST =
  /^(fcm\.googleapis\.com|([a-z\d-]+\.)*push\.services\.mozilla\.com|([a-z\d-]+\.)*push\.apple\.com|([a-z\d-]+\.)+notify\.windows\.com)$/;

/** `PUT /api/push`: liga as notificações no aparelho desta sessão, ou muda as escolhas dele. */
export const pushDeviceRequestSchema = z.strictObject({
  endpoint: z.url({ protocol: /^https$/, hostname: PUSH_HOST }).max(1_000),
  /** Chave pública do navegador: um ponto da curva P-256, em base64url. */
  p256dh: z.string().regex(/^B[\w-]{86}$/),
  /** 16 bytes em base64url. */
  auth: z.string().regex(/^[\w-]{22}$/),
  /** Se o aviso mostra remetente e assunto, que aparecem na tela bloqueada. */
  showsContent: z.boolean(),
  locale: pushLocaleSchema,
});
export type PushDeviceRequest = z.infer<typeof pushDeviceRequestSchema>;

/** `GET /api/push`. `device` é o desta sessão, e vazio quando está desligado. */
export const pushStateSchema = z.strictObject({
  publicKey: z.string(),
  device: z
    .strictObject({ endpoint: z.string(), showsContent: z.boolean(), locale: pushLocaleSchema })
    .nullable(),
});
export type PushState = z.infer<typeof pushStateSchema>;
