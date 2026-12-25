import * as z from 'zod';

const API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT = 15_000;
const PAGE_SIZE = 50;
/** Impede que uma resposta errada prenda o Worker em páginas sem fim. */
const MAX_PAGES = 20;

/** `rejected`: o token vale, mas a mudança não foi aceita. */
export type CloudflareFailure = 'refused' | 'forbidden' | 'unreachable' | 'rejected';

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
  id: idSchema,
  enabled: z.boolean(),
  priority: z.number().catch(0),
  matchers: z.array(z.object({ type: z.string(), value: z.string().optional() })),
  actions: z.array(z.object({ type: z.string(), value: z.array(z.string()).optional() })),
});
export type RoutingRule = z.infer<typeof ruleSchema>;

const recordSchema = z.object({
  type: z.string(),
  name: z.string(),
  content: z.string(),
  priority: z.number().optional(),
});
export type RequiredRecord = z.infer<typeof recordSchema>;

/** O domínio traz só a lista. O subdomínio traz também o que falta. */
const requiredRecordsSchema = z.union([
  z.array(recordSchema).transform((records) => ({ records, missing: undefined })),
  z
    .object({
      records: z.array(recordSchema),
      errors: z.array(z.object({ missing: recordSchema.optional() })),
    })
    .transform(({ records, errors }) => ({
      records,
      missing: errors.flatMap(({ missing }) => missing ?? []),
    })),
]);

const envelopeSchema = z.object({
  result: z.unknown(),
  result_info: z.object({ total_count: z.number() }).partial().nullish(),
});

const toWorker = (worker: string) => ({
  enabled: true,
  actions: [{ type: 'worker', value: [worker] }],
});

/** Só o que o Andoriko usa da API do Cloudflare. */
export function createCloudflareApi(token: string) {
  async function send(
    path: string,
    change?: { method: 'POST' | 'PUT' | 'PATCH'; body: object },
  ): Promise<z.infer<typeof envelopeSchema>> {
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, {
        method: change?.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(change && { 'Content-Type': 'application/json' }),
        },
        body: change === undefined ? null : JSON.stringify(change.body),
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new CloudflareError('unreachable');
    }
    if (!response.ok) {
      await response.body?.cancel();
      const { status } = response;
      if (status === 401) throw new CloudflareError('refused');
      if (status === 403) throw new CloudflareError('forbidden');
      if (change !== undefined && status < 500 && status !== 429) {
        throw new CloudflareError('rejected');
      }
      // Na leitura, um token malformado dá 400.
      throw new CloudflareError(status === 400 ? 'refused' : 'unreachable');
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
      const { result, result_info: info } = await send(`${path}?${query}`);
      const found = parse(z.array(schema), result);
      items.push(...found);
      if (found.length === 0 || items.length >= (info?.total_count ?? 0)) return items;
    }
    throw new CloudflareError('unreachable');
  }

  return {
    listZones: () => readAll('/zones', zoneSchema),
    readRouting: async (zoneId: string) =>
      parse(routingSchema, (await send(`/zones/${zoneId}/email/routing`)).result),
    /** O que o DNS precisa ter para receber. Não muda nada. */
    async readRequiredRecords(zoneId: string, subdomain: string | undefined) {
      const query =
        subdomain === undefined ? '' : `?${new URLSearchParams({ subdomain }).toString()}`;
      const { result } = await send(`/zones/${zoneId}/email/routing/dns${query}`);
      return parse(requiredRecordsSchema, result);
    },
    /**
     * Liga o recebimento e cria no DNS o que falta. Pode ser repetido. O nome só vai no subdomínio:
     * com o do próprio domínio, o Cloudflare recusa (erro 2007).
     */
    async enableRouting(zoneId: string, subdomain: string | undefined): Promise<void> {
      const body = subdomain === undefined ? {} : { name: subdomain };
      await send(`/zones/${zoneId}/email/routing/dns`, { method: 'POST', body });
    },
    async setSubaddressing(zoneId: string, isOn: boolean): Promise<void> {
      const body = { support_subaddress: isOn };
      await send(`/zones/${zoneId}/email/routing`, { method: 'PATCH', body });
    },
    /** Cria a regra do endereço ou troca a que ele já tem. */
    async routeAddress(
      zoneId: string,
      address: string,
      worker: string,
      current: RoutingRule | undefined,
    ): Promise<void> {
      const rules = `/zones/${zoneId}/email/routing/rules`;
      const body = {
        name: `Andoriko: ${address}`,
        priority: current?.priority ?? 0,
        matchers: [{ type: 'literal', field: 'to', value: address }],
        ...toWorker(worker),
      };
      await (current === undefined
        ? send(rules, { method: 'POST', body })
        : send(`${rules}/${current.id}`, { method: 'PUT', body }));
    },
    async routeCatchAll(zoneId: string, worker: string): Promise<void> {
      const body = { name: 'Andoriko', matchers: [{ type: 'all' }], ...toWorker(worker) };
      await send(`/zones/${zoneId}/email/routing/rules/catch_all`, { method: 'PUT', body });
    },
    /** Inclui o catch-all. */
    listRules: (zoneId: string) => readAll(`/zones/${zoneId}/email/routing/rules`, ruleSchema),
  };
}
export type CloudflareApi = ReturnType<typeof createCloudflareApi>;
