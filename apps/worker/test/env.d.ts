declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('../src/index');
  }
  interface Env {
    DB: D1Database;
    RAW: R2Bucket;
    BACKUP: R2Bucket;
    INBOUND: Queue<import('../src/modules/inbound/inbound.service').InboundJob>;
    OUTBOUND: Queue<import('../src/modules/outbound/outbound.service').OutboundJob>;
    BACKUPS: Queue<import('../src/modules/backup/backup.service').BackupJob>;
    EMAIL: SendEmail;
    LIVE: DurableObjectNamespace<import('../src/modules/live/live-updates').LiveUpdates>;
    APP_URL: string;
    SETUP_CODE: string;
    ENCRYPTION_KEY: string;
    PUSH_KEY: string;
    /** Bancos sem nenhuma migration, só para testar a atualização. */
    EMPTY_DB: D1Database;
    PREVIOUS_DB: D1Database;
    MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
