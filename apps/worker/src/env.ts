import type { BackupJob } from './modules/backup/backup.service';
import type { InboundJob } from './modules/inbound/inbound.service';
import type { LiveUpdates } from './modules/live/live-updates';
import type { OutboundJob } from './modules/outbound/outbound.service';

/** Bindings e variáveis do `wrangler.jsonc`. As variáveis só valem depois de `loadConfig`. */
export interface Env {
  DB: D1Database;
  RAW: R2Bucket;
  BACKUP: R2Bucket;
  INBOUND: Queue<InboundJob>;
  OUTBOUND: Queue<OutboundJob>;
  BACKUPS: Queue<BackupJob>;
  EMAIL: SendEmail;
  LIVE: DurableObjectNamespace<LiveUpdates>;
  APP_URL?: string;
  WORKER_NAME?: string;
  /** `button`, se a instalação veio do botão "Deploy to Cloudflare". */
  INSTALLED_BY?: string;
  SETUP_CODE?: string;
  ENCRYPTION_KEY?: string;
  PUSH_KEY?: string;
}
