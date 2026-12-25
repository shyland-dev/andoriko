import { resolve4, resolveNs, Resolver } from 'node:dns/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const DEADLINE = 3 * 60_000;
const INTERVAL = 5_000;
const REQUEST_TIMEOUT = 10_000;

export interface HealthTools {
  /** O endereço já existe nos servidores oficiais do domínio. */
  isPublished: (hostname: string) => Promise<boolean>;
  responds: (url: string) => Promise<boolean>;
  now: () => number;
  wait: (milliseconds: number) => Promise<unknown>;
}

/** Sobe a partir do domínio de cima: perguntar pelo próprio endereço criaria a resposta em cache. */
async function findNameServers(hostname: string): Promise<string[]> {
  const labels = hostname.split('.');
  for (let start = 1; start < labels.length - 1; start += 1) {
    try {
      return await resolveNs(labels.slice(start).join('.'));
    } catch {
      // Um subdomínio sem servidores próprios: tenta o nível de cima.
    }
  }
  return [];
}

/** Pergunta direto aos servidores oficiais, que não guardam respostas antigas. */
export async function isPublished(hostname: string): Promise<boolean> {
  try {
    const names = await findNameServers(hostname);
    if (names.length === 0) return false;
    const answers = await Promise.all(
      names.map(async (name) => {
        const resolver = new Resolver({ timeout: 3_000, tries: 2 });
        resolver.setServers(await resolve4(name));
        return resolver.resolve4(hostname);
      }),
    );
    return answers.every((addresses) => addresses.length > 0);
  } catch {
    return false;
  }
}

async function responds(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) })).ok;
  } catch {
    // Sem certificado ainda: é o esperado logo depois de publicar.
    return false;
  }
}

/**
 * Espera a instalação responder. Só procura o endereço pela rede local depois que ele existe nos
 * servidores oficiais: antes disso, o DNS da casa guardaria um "não existe" por até 30 minutos, e
 * o endereço não abriria em nenhum aparelho.
 */
export async function waitUntilHealthy(
  url: string,
  tools: HealthTools = { isPublished, responds, now: Date.now, wait: sleep },
): Promise<boolean> {
  const { hostname } = new URL(url);
  const deadline = tools.now() + DEADLINE;
  let published = false;
  while (tools.now() < deadline) {
    if (published) {
      if (await tools.responds(`${url}/api/health`)) return true;
    } else {
      published = await tools.isPublished(hostname);
    }
    // Depois de publicado, a espera também dá tempo para o registro chegar às outras regiões.
    await tools.wait(INTERVAL);
  }
  return false;
}
