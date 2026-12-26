import type { SendingDomain, SendProviderSettings, User } from '@andoriko/contracts';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, sendProviders } from '../../db/schema';
import { activityRecord } from '../audit/audit.repository';

const domainOf = sql.raw("substr(a.address, instr(a.address, '@') + 1)");

/** Os domínios que têm endereço na instalação. */
export async function listSendingDomains(database: D1Database): Promise<SendingDomain[]> {
  const rows = await drizzle(database).all<{ domain: string; settings: string | null }>(sql`
    SELECT DISTINCT ${domainOf} AS domain, p.settings
    FROM ${addresses} a
    LEFT JOIN ${sendProviders} p ON p.domain = ${domainOf}
    ORDER BY 1
  `);
  return rows.map(({ domain, settings }) => ({
    domain,
    provider:
      settings === null ? { kind: 'cloudflare' } : (JSON.parse(settings) as SendProviderSettings),
  }));
}

export interface StoredProvider {
  settings: SendProviderSettings;
  /** Cifrada. */
  credential: string;
}

/** Vazio quando o domínio envia pelo Cloudflare. */
export async function findProvider(
  database: D1Database,
  domain: string,
): Promise<StoredProvider | undefined> {
  const [row] = await drizzle(database)
    .select({ settings: sendProviders.settings, credential: sendProviders.credential })
    .from(sendProviders)
    .where(eq(sendProviders.domain, domain));
  return row;
}

/**
 * Troca o provedor e registra quem trocou. Sem `provider`, o domínio volta a enviar pelo
 * Cloudflare, e a credencial deixa de existir.
 */
export async function changeProvider(
  database: D1Database,
  domain: string,
  provider: StoredProvider | undefined,
  actor: User,
): Promise<void> {
  const db = drizzle(database);
  const values = provider && { ...provider, changedAt: Date.now() };
  await db.batch([
    values === undefined
      ? db.delete(sendProviders).where(eq(sendProviders.domain, domain))
      : db
          .insert(sendProviders)
          .values({ domain, ...values })
          .onConflictDoUpdate({ target: sendProviders.domain, set: values }),
    activityRecord(database, actor, {
      kind: 'sending_provider_changed',
      domain,
      provider: provider?.settings.kind ?? 'cloudflare',
    }),
  ]);
}
