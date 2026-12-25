import type { SendingDomain, SendProviderSettings, UserId } from '@andoriko/contracts';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

import { addresses, mailboxMembers, sendProviders } from '../../db/schema';

const domainOf = sql.raw("substr(a.address, instr(a.address, '@') + 1)");

/**
 * Os domínios em que a pessoa acessa todas as caixas. A escolha vale para o domínio inteiro, e quem
 * só acessa uma caixa desviaria o que as outras pessoas enviam.
 */
export async function listSendingDomains(
  database: D1Database,
  userId: UserId,
): Promise<SendingDomain[]> {
  const rows = await drizzle(database).all<{ domain: string; settings: string | null }>(sql`
    SELECT ${domainOf} AS domain, p.settings
    FROM ${addresses} a
    LEFT JOIN ${mailboxMembers} m ON m.mailbox_id = a.mailbox_id AND m.user_id = ${userId}
    LEFT JOIN ${sendProviders} p ON p.domain = ${domainOf}
    GROUP BY 1
    HAVING count(*) = count(m.user_id)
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

export async function saveProvider(
  database: D1Database,
  domain: string,
  provider: StoredProvider,
  changedAt: number,
): Promise<void> {
  const values = { ...provider, changedAt };
  await drizzle(database)
    .insert(sendProviders)
    .values({ domain, ...values })
    .onConflictDoUpdate({ target: sendProviders.domain, set: values });
}

/** O domínio volta a enviar pelo Cloudflare, e a credencial deixa de existir. */
export async function deleteProvider(database: D1Database, domain: string): Promise<void> {
  await drizzle(database).delete(sendProviders).where(eq(sendProviders.domain, domain));
}
