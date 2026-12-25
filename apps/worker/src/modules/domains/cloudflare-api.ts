import * as z from 'zod';

const API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT = 15_000;
const PAGE_SIZE = 50;
/** Impede que uma resposta errada prenda o Worker em páginas sem fim. */
const MAX_PAGES = 20;

export type CloudflareFailure = 'refused' | 'forbidden' | 'unreachable';

/** O Cloudflare não fez o que foi pedido. Nunca leva o token nem o texto da resposta. */
export class CloudflareError extends Error {
  readonly reason: CloudflareFailure;

  constructor(reason: CloudflareFailure) {
    super(`Cloudflare: ${reason}`);
    this.name = 'CloudflareError';
    this.reason = reason;
  }
}

const idSchema = z.string().regex(/^[\da-f]{32}$/);
const zoneSchema = z.object({ id: idSchema, name: z.string(), status: z.string() });
export type Zone = z.infer<typeof zoneSchema>;

const routingSchema = z.object({
  enabled: z.boolean(),
  status: z.string().optional(),
  support_subaddress: z.boolean().optional(),
});
export type RoutingSettings = z.infer<typeof routingSchema>;

const ruleSchema = z.object({
  enabled: z.boolean(),
  priority: z.number().catch(0),
  matchers: z.array(z.object({ type: z.string(), value: z.string().optional() })),
  actions: z.array(z.object({ type: z.string(), value: z.array(z.string()).optional() })),
});
export type RoutingRule = z.infer<typeof ruleSchema>;

const envelopeSchema = z.object({
  result: z.unknown(),
  result_info: z.object({ total_count: z.number() }).partial().nullish(),
});

/** Só o que o Andoriko usa da API do Cloudflare. */
export function createCloudflareApi(token: string) {
  async function read(path: string): Promise<z.infer<typeof envelopeSchema>> {
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new CloudflareError('unreachable');
    }
    if (!response.ok) {
      await response.body?.cancel();
      // Um token malformado dá 400, e um que não vale, 401.
      if (response.status === 400 || response.status === 401) throw new CloudflareError('refused');
      throw new CloudflareError(response.status === 403 ? 'forbidden' : 'unreachable');
    }
    const body = envelopeSchema.safeParse(await response.json().catch(() => undefined));
    if (!body.success) throw new CloudflareError('unreachable');
    return body.data;
  }

  function parse<Output>(schema: z.ZodType<Output>, value: unknown): Output {
    const parsed = schema.safeParse(value);
    // Um formato novo não pode virar um diagnóstico errado.
    if (!parsed.success) throw new CloudflareError('unreachable');
    return parsed.data;
  }

  async function readAll<Item>(path: string, schema: z.ZodType<Item>): Promise<Item[]> {
    const items: Item[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const query = `page=${page.toString()}&per_page=${PAGE_SIZE.toString()}`;
      const { result, result_info: info } = await read(`${path}?${query}`);
      const found = parse(z.array(schema), result);
      items.push(...found);
      if (found.length === 0 || items.length >= (info?.total_count ?? 0)) return items;
    }
    throw new CloudflareError('unreachable');
  }

  return {
    listZones: () => readAll('/zones', zoneSchema),
    readRouting: async (zoneId: string) =>
      parse(routingSchema, (await read(`/zones/${zoneId}/email/routing`)).result),
    /** Inclui o catch-all. */
    listRules: (zoneId: string) => readAll(`/zones/${zoneId}/email/routing/rules`, ruleSchema),
  };
}
export type CloudflareApi = ReturnType<typeof createCloudflareApi>;
