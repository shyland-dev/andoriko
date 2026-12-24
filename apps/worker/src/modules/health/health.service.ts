import type { Health } from '@andoriko/contracts';

import { toLoggableError } from '../../db/loggable-error';
import type { Env } from '../../env';
import { pingDatabase } from './health.repository';

type CheckResult = Health['checks']['database'];

async function check(name: string, run: () => Promise<unknown>): Promise<CheckResult> {
  try {
    await run();
    return 'ok';
  } catch (error) {
    console.error(`Falha na checagem: ${name}`, toLoggableError(error));
    return 'unavailable';
  }
}

export async function getHealth(env: Env): Promise<Health> {
  const [database, storage] = await Promise.all([
    check('database', () => pingDatabase(env.DB)),
    // O objeto não precisa existir: só um bucket inacessível gera erro.
    check('storage', () => env.RAW.head('health')),
  ]);
  const status = database === 'ok' && storage === 'ok' ? 'ok' : 'unavailable';
  return { status, checks: { database, storage } };
}
