import type { VersionInfo } from '@andoriko/contracts';
import * as z from 'zod';

import { version as installed } from '../../../../../package.json';
import type { Env } from '../../env';

/** A branch `prod` só muda quando uma versão é publicada. Não é a API do GitHub, que limita por IP. */
const PUBLISHED = 'https://raw.githubusercontent.com/shyland-dev/andoriko/prod/package.json';
const TIMEOUT = 5_000;
const DAY = 24 * 60 * 60;
const HOUR = 60 * 60;

const publishedSchema = z.object({ version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/) });

/** O pedido não leva nada sobre a instalação. O Cloudflare guarda a resposta por um dia. */
async function readPublished(): Promise<string | null> {
  try {
    const response = await fetch(PUBLISHED, {
      signal: AbortSignal.timeout(TIMEOUT),
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { '200': DAY, '400-499': HOUR, '500-599': 0 },
      },
    });
    if (!response.ok) return null;
    return publishedSchema.parse(await response.json()).version;
  } catch {
    return null;
  }
}

export function isNewer(candidate: string, current: string): boolean {
  return candidate.localeCompare(current, 'en', { numeric: true }) > 0;
}

export async function getVersion(env: Env): Promise<VersionInfo> {
  const latest = await readPublished();
  return {
    installed,
    latest,
    isOutdated: latest !== null && isNewer(latest, installed),
    installedBy: env.INSTALLED_BY === 'button' ? 'button' : 'cli',
  };
}
