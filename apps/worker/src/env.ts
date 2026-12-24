import type { InboundJob } from './modules/inbound/inbound.service';

/** Bindings e variáveis do `wrangler.jsonc`. As variáveis só valem depois de `loadConfig`. */
export interface Env {
  DB: D1Database;
  RAW: R2Bucket;
  INBOUND: Queue<InboundJob>;
  APP_URL?: string;
  SETUP_CODE?: string;
  ENCRYPTION_KEY?: string;
}
