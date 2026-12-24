import { createUuidV7 } from '@andoriko/core';

import type { Env } from '../../env';
import { filterUnregistered, listStuckDeliveries } from './inbound.repository';
import { RAW_PREFIX } from './inbound.service';

const MINUTE = 60_000;
/** Mais do que a fila leva para esgotar as tentativas: antes disso, ela ainda pode terminar. */
const GRACE = 15 * MINUTE;
const WINDOW = 3 * 24 * 60 * MINUTE;
const MAX_STUCK = 1_000;
/** Limite de avisos em um envio só. */
const QUEUE_BATCH = 100;

/** Os ids começam pela hora, então o R2 lista os originais em ordem de chegada. */
const firstIdAt = (time: number) => createUuidV7(time, new Uint8Array(10));

/** Originais guardados cujo aviso nunca chegou à fila. */
async function listUnregistered(env: Env, now: number): Promise<string[]> {
  const until = firstIdAt(now - GRACE);
  const found: string[] = [];
  let startAfter = `${RAW_PREFIX}${firstIdAt(now - WINDOW)}`;
  for (;;) {
    const page = await env.RAW.list({ prefix: RAW_PREFIX, startAfter });
    const ids = page.objects
      .map(({ key }) => key.slice(RAW_PREFIX.length, -'.eml'.length))
      .filter((id) => id < until);
    if (ids.length > 0) found.push(...(await filterUnregistered(env.DB, ids)));
    const last = page.objects.at(-1);
    if (!page.truncated || last === undefined || ids.length < page.objects.length) return found;
    startAfter = last.key;
  }
}

/** Devolve para a fila o que ficou parado. Repetir um aviso não duplica a mensagem. */
export async function recoverDeliveries(env: Env, now: number): Promise<void> {
  const [stuck, unregistered] = await Promise.all([
    listStuckDeliveries(env.DB, now - GRACE, MAX_STUCK),
    listUnregistered(env, now),
  ]);
  const jobs = [...stuck, ...unregistered].map((deliveryId) => ({ body: { deliveryId } }));
  for (let start = 0; start < jobs.length; start += QUEUE_BATCH) {
    await env.INBOUND.sendBatch(jobs.slice(start, start + QUEUE_BATCH));
  }
  if (jobs.length > 0) console.warn(`Entregas devolvidas para a fila: ${jobs.length.toString()}`);
}
