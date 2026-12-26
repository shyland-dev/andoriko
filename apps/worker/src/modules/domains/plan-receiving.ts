import { createHash } from 'node:crypto';

import type { ReceivingBlocker, ReceivingPlan } from '@andoriko/contracts';

import type { CloudflareApi, RequiredRecord, Zone } from './cloudflare-api';
import { CLOUDFLARE_MX, routingStateOf } from './diagnose-domain';
import { resolveMx, resolveTxt } from './public-dns';

const CLOUDFLARE_SPF = /\binclude:_spf\.mx\.cloudflare\.net\b/i;
const isSpf = (text: string) => /^v=spf1\b/i.test(text);

/** Sem o ponto final do servidor nem as aspas do texto. */
const clean = ({ type, content }: RequiredRecord) =>
  type === 'MX' ? content.replace(/\.$/, '').toLowerCase() : content.replace(/^"|"$/g, '');

const isSame = (first: RequiredRecord, second: RequiredRecord) =>
  first.type === second.type && first.name === second.name && clean(first) === clean(second);

/** O que ligar o recebimento vai criar no DNS, e o que impede. Só lê. */
export async function planReceiving(
  api: CloudflareApi,
  zone: Zone,
  host: string,
): Promise<ReceivingPlan> {
  const isSubdomain = host !== zone.name;
  const [settings, required, servers, texts] = await Promise.all([
    api.readRouting(zone.id),
    api.readRequiredRecords(zone.id, isSubdomain ? host : undefined),
    resolveMx(host),
    resolveTxt(host),
  ]);
  const isRoutingReady = routingStateOf(settings) === 'ready';
  const others = servers.filter((server) => !server.endsWith(CLOUDFLARE_MX));
  const otherSpf = texts.find((text) => isSpf(text) && !CLOUDFLARE_SPF.test(text));

  const isPublished = async (record: RequiredRecord): Promise<boolean> => {
    const content = clean(record);
    if (record.type === 'MX') return servers.includes(content);
    const found = record.name === host ? texts : await resolveTxt(record.name);
    return found.some((text) =>
      isSpf(content) ? isSpf(text) && CLOUDFLARE_SPF.test(text) : text === content,
    );
  };
  const records = await Promise.all(
    required.records.map(async (record) => ({
      type: record.type === 'MX' ? ('MX' as const) : ('TXT' as const),
      name: record.name,
      content: clean(record),
      priority: record.priority ?? null,
      // O Cloudflare sabe melhor que o DNS público, que demora a mostrar o que acabou de mudar.
      exists:
        required.missing === undefined
          ? isRoutingReady || (await isPublished(record))
          : !required.missing.some((item) => isSame(item, record)),
    })),
  );

  const isReady = isRoutingReady && others.length === 0 && records.every(({ exists }) => exists);
  const createsSpf = records.some(({ content, exists }) => !exists && isSpf(content));
  const blockers: ReceivingBlocker[] = [];
  if (!isReady) {
    if (zone.status !== 'active') blockers.push({ kind: 'inactive' });
    if (isSubdomain && !isRoutingReady) blockers.push({ kind: 'domain_first' });
    if (others.length > 0) blockers.push({ kind: 'other_servers', servers: others.toSorted() });
    if (otherSpf !== undefined && createsSpf) {
      blockers.push({ kind: 'other_spf', record: otherSpf });
    }
  }
  const plan = { host, isReady, records, blockers };
  const version = createHash('sha256').update(JSON.stringify(plan)).digest('base64url');
  return { ...plan, version };
}
