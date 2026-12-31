import type {
  ActivityEvent,
  ActivityId,
  BackupFailure,
  BackupId,
  BackupPhase,
  BackupStatus,
  BackupTrigger,
  DeliveryStatus,
  DraftAttachmentId,
  DraftContent,
  DraftId,
  DraftSource,
  FilterActions,
  FilterConditions,
  FilterId,
  InviteId,
  InvitedRole,
  MailboxId,
  MessageId,
  PictureId,
  PushLocale,
  RetentionDays,
  Role,
  SendFailure,
  SendProviderSettings,
  SendStatus,
  SpamLevel,
  SpamReason,
  SuppressionReason,
  ThreadId,
  UserId,
  WrittenBody,
} from '@andoriko/contracts';
import type { CheckResult } from '@andoriko/core';
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** Configuração da instalação. O valor é JSON, validado por quem lê. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const users = sqliteTable('users', {
  id: text('id').$type<UserId>().primaryKey(),
  name: text('name').notNull(),
  /** Usado para entrar. Sempre em minúsculas. */
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  /** SHA-256 da chave que recupera a conta sem senha nem segundo fator. */
  recoveryKeyHash: text('recovery_key_hash'),
  createdAt: integer('created_at').notNull(),
  role: text('role').$type<Role>().notNull().default('member'),
  /** Quem tem data aqui não entra, e nenhuma sessão dela vale. */
  disabledAt: integer('disabled_at'),
  /** Quando o cron apaga a conta. Até lá, dá para restaurar. */
  deletesAt: integer('deletes_at'),
  /** Recebe o link para trocar a senha. Só é gravado depois de confirmado. */
  recoveryEmail: text('recovery_email'),
  /** A foto fica no R2. */
  picture: text('picture').$type<PictureId>(),
});

/** `confirm` prova que o e-mail de recuperação é da pessoa. `reset` troca a senha. */
export type EmailLinkPurpose = 'confirm' | 'reset';

/** Links de uso único que vão por e-mail. */
export const emailLinks = sqliteTable(
  'email_links',
  {
    /** SHA-256 do token. O token em si só existe no link. */
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose').$type<EmailLinkPurpose>().notNull(),
    /** Para onde o link foi. */
    email: text('email').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [index('email_links_user_id_idx').on(table.userId)],
);

export const invites = sqliteTable('invites', {
  id: text('id').$type<InviteId>().primaryKey(),
  /** SHA-256 do token. O token em si só existe no link. */
  tokenHash: text('token_hash').notNull().unique(),
  /** Para quem é. A pessoa pode mudar ao criar a conta. */
  name: text('name').notNull(),
  role: text('role').$type<InvitedRole>().notNull(),
  createdBy: text('created_by')
    .$type<UserId>()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at').notNull(),
});

/** Ações de administração. `actorId` não é chave estrangeira: o registro fica se a pessoa sair. */
export const auditLog = sqliteTable('audit_log', {
  /** UUID v7: a ordem do id é a ordem do que aconteceu. */
  id: text('id').$type<ActivityId>().primaryKey(),
  occurredAt: integer('occurred_at').notNull(),
  actorId: text('actor_id').$type<UserId | 'system'>().notNull(),
  actorName: text('actor_name').notNull(),
  event: text('event', { mode: 'json' }).$type<ActivityEvent>().notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 do token. O token em si só existe no cookie. */
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    /** Última vez que a pessoa provou quem é: ao entrar ou ao confirmar a identidade. */
    verifiedAt: integer('verified_at').notNull().default(0),
    lastSeenAt: integer('last_seen_at').notNull().default(0),
    browser: text('browser'),
    system: text('system'),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
);

/** Aparelhos com notificações ligadas. Um por sessão: quando ela acaba, eles somem junto. */
export const pushDevices = sqliteTable('push_devices', {
  sessionId: text('session_id')
    .primaryKey()
    .references(() => sessions.id, { onDelete: 'cascade' }),
  /** Dado pelo navegador. Quem o tem pode tentar avisar o aparelho: não vai para o log. */
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  showsContent: integer('shows_content', { mode: 'boolean' }).notNull(),
  locale: text('locale').$type<PushLocale>().notNull(),
});

export const totpSecrets = sqliteTable('totp_secrets', {
  userId: text('user_id')
    .$type<UserId>()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Cifrado com a ENCRYPTION_KEY. */
  sealedSecret: text('sealed_secret').notNull(),
  /** Vazio enquanto a pessoa não confirma o primeiro código. */
  confirmedAt: integer('confirmed_at'),
  /** Último intervalo de 30 s aceito, para um código não valer duas vezes. */
  lastUsedStep: integer('last_used_step').notNull().default(0),
});

export const recoveryCodes = sqliteTable(
  'recovery_codes',
  {
    codeHash: text('code_hash').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (table) => [index('recovery_codes_user_id_idx').on(table.userId)],
);

export const passkeys = sqliteTable(
  'passkeys',
  {
    /** Id da credencial, em base64url. */
    id: text('id').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Chave pública no formato COSE, em base64url. */
    publicKey: text('public_key').notNull(),
    counter: integer('counter').notNull(),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at'),
  },
  (table) => [index('passkeys_user_id_idx').on(table.userId)],
);

/** Desafios em aberto. Cada um vale uma vez e por poucos minutos. */
export const passkeyChallenges = sqliteTable(
  'passkey_challenges',
  {
    challenge: text('challenge').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [index('passkey_challenges_expires_at_idx').on(table.expiresAt)],
);

/** Tentativas de acesso por conta e por rede. As linhas vencidas são apagadas a cada tentativa. */
export const accessAttempts = sqliteTable(
  'access_attempts',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetsAt: integer('resets_at').notNull(),
  },
  (table) => [index('access_attempts_resets_at_idx').on(table.resetsAt)],
);

export const mailboxes = sqliteTable('mailboxes', {
  id: text('id').$type<MailboxId>().primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  /** Com data, a caixa está fechada: ninguém a abre, ela recusa e-mail, e o cron a apaga no dia. */
  deletesAt: integer('deletes_at'),
  spamLevel: text('spam_level').$type<SpamLevel>().notNull().default('normal'),
  /** Sem valor, a pasta não se esvazia sozinha. */
  trashDays: integer('trash_days').$type<RetentionDays>(),
  spamDays: integer('spam_days').$type<RetentionDays>(),
  /** A foto fica no R2. */
  picture: text('picture').$type<PictureId>(),
});

/** Quem acessa cada caixa. Toda leitura de mensagem depende desta tabela. */
export const mailboxMembers = sqliteTable(
  'mailbox_members',
  {
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    signature: text('signature', { mode: 'json' }).$type<WrittenBody>().notNull().default([]),
  },
  (table) => [
    primaryKey({ columns: [table.mailboxId, table.userId] }),
    index('mailbox_members_user_id_idx').on(table.userId),
  ],
);

/** Endereços que recebem e-mail. Cada um chega em uma caixa. */
export const addresses = sqliteTable(
  'addresses',
  {
    /** Sempre em minúsculas. */
    address: text('address').primaryKey(),
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
  },
  (table) => [index('addresses_mailbox_id_idx').on(table.mailboxId)],
);

/** Uma linha por original guardado no R2. A chave dele vem do id. */
export const inboundDeliveries = sqliteTable(
  'inbound_deliveries',
  {
    id: text('id').primaryKey(),
    recipient: text('recipient').notNull(),
    size: integer('size').notNull(),
    receivedAt: integer('received_at').notNull(),
    status: text('status', {
      enum: ['pending', 'processed', 'duplicate', 'failed', 'imported'],
    }).notNull(),
  },
  (table) => [index('inbound_deliveries_status_idx').on(table.status, table.receivedAt)],
);

const flag = (name: string) => integer(name, { mode: 'boolean' }).notNull().default(false);
const check = (name: string) => text(name).$type<CheckResult>().notNull().default('none');

/** O HTML e os anexos ficam no R2. O índice de busca é a tabela `message_search`, na migration. */
export const messages = sqliteTable(
  'messages',
  {
    /** Liga a mensagem ao índice de busca, que só aceita número. Não sai da API. */
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    /** Na mensagem recebida, é o id da entrega. */
    id: text('id').$type<MessageId>().notNull().unique(),
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    /** Id da primeira mensagem conhecida da conversa. */
    threadId: text('thread_id').$type<ThreadId>().notNull(),
    folder: text('folder', {
      enum: ['inbox', 'archive', 'sent', 'scheduled', 'spam', 'trash'],
    }).notNull(),
    /** `Message-ID` do cabeçalho. Vem de quem enviou: pode faltar ou se repetir. */
    rfcId: text('rfc_id'),
    fingerprint: text('fingerprint').notNull().unique(),
    fromName: text('from_name').notNull(),
    fromAddress: text('from_address').notNull(),
    subject: text('subject').notNull(),
    snippet: text('snippet').notNull(),
    text: text('text').notNull(),
    size: integer('size').notNull(),
    /** Data que quem enviou informou. A ordem da lista usa a de recebimento. */
    sentAt: integer('sent_at'),
    receivedAt: integer('received_at').notNull(),
    hasHtml: flag('has_html'),
    isTruncated: flag('is_truncated'),
    isUnreadable: flag('is_unreadable'),
    isRead: flag('is_read'),
    isStarred: flag('is_starred'),
    spf: check('spf'),
    dkim: check('dkim'),
    dmarc: check('dmarc'),
    /** Só na que foi sozinha para o spam. */
    spamReasons: text('spam_reasons', { mode: 'json' }).$type<SpamReason[]>(),
    /**
     * Quando mudou de pasta. Os gatilhos da migration 0029 preenchem, para nenhum caminho esquecer: o
     * prazo da lixeira e do spam conta daqui.
     */
    movedAt: integer('moved_at'),
  },
  (table) => [
    index('messages_received_idx').on(table.mailboxId, table.receivedAt),
    index('messages_starred_idx')
      .on(table.mailboxId, table.receivedAt)
      .where(sql`is_starred = 1`),
    index('messages_unread_idx')
      .on(table.mailboxId, table.folder)
      .where(sql`is_read = 0`),
    index('messages_folder_idx').on(table.mailboxId, table.folder, table.receivedAt),
    index('messages_thread_idx').on(table.mailboxId, table.threadId, table.receivedAt),
    index('messages_rfc_id_idx').on(table.mailboxId, table.rfcId),
    index('messages_moved_idx')
      .on(table.mailboxId, table.folder, table.movedAt)
      .where(sql`moved_at IS NOT NULL`),
  ],
);

/**
 * Arquivos de mensagens e fotos que já saíram do banco. Só somem daqui depois de apagados do R2: uma
 * parada no meio não deixa sobras.
 */
export const removedFiles = sqliteTable('removed_files', { key: text('key').primaryKey() });

const messageId = () =>
  text('message_id')
    .$type<MessageId>()
    .notNull()
    .references(() => messages.id, { onDelete: 'cascade' });

export const messageRecipients = sqliteTable(
  'message_recipients',
  {
    messageId: messageId(),
    position: integer('position').notNull(),
    kind: text('kind', { enum: ['to', 'cc', 'bcc', 'reply_to'] }).notNull(),
    name: text('name').notNull(),
    address: text('address').notNull(),
    /** Só nas enviadas, quando chega notícia da entrega. */
    deliveryStatus: text('delivery_status').$type<DeliveryStatus>(),
    deliveryDetail: text('delivery_detail'),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.position] }),
    index('message_recipients_address_idx').on(table.address),
  ],
);

/** Mensagens citadas nos cabeçalhos. Ligam a conversa mesmo quando a resposta chega primeiro. */
export const messageReferences = sqliteTable(
  'message_references',
  {
    messageId: messageId(),
    mailboxId: text('mailbox_id').$type<MailboxId>().notNull(),
    rfcId: text('rfc_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.rfcId] }),
    index('message_references_rfc_id_idx').on(table.mailboxId, table.rfcId),
  ],
);

export const attachments = sqliteTable(
  'attachments',
  {
    messageId: messageId(),
    position: integer('position').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    contentId: text('content_id'),
    isInline: flag('is_inline'),
    size: integer('size').notNull(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.position] })],
);

/** O envio de cada mensagem escrita aqui. Também é o que a diferencia de uma recebida. */
export const outbox = sqliteTable(
  'outbox',
  {
    messageId: messageId().primaryKey(),
    /** Quem enviou: só essa pessoa desfaz e vê as cópias ocultas. */
    userId: text('user_id')
      .$type<UserId>()
      .references(() => users.id, { onDelete: 'set null' }),
    status: text('status').$type<SendStatus>().notNull(),
    sendAt: integer('send_at').notNull(),
    /** Vezes em que o provedor pediu para tentar mais tarde. */
    attempts: integer('attempts').notNull().default(0),
    failure: text('failure').$type<SendFailure>(),
    /** Id dado pelo provedor, que volta nos avisos de entrega. */
    providerId: text('provider_id'),
    changedAt: integer('changed_at').notNull(),
  },
  (table) => [
    index('outbox_status_idx').on(table.status, table.sendAt),
    index('outbox_provider_idx').on(table.providerId),
  ],
);

/** Só os domínios que não enviam pelo Cloudflare. */
export const sendProviders = sqliteTable('send_providers', {
  domain: text('domain').primaryKey(),
  settings: text('settings', { mode: 'json' }).$type<SendProviderSettings>().notNull(),
  /** Chave ou senha, cifrada com a `ENCRYPTION_KEY`. Nunca sai da API. */
  credential: text('credential').notNull(),
  changedAt: integer('changed_at').notNull(),
});

/** Remetentes cujas imagens remotas aparecem sem perguntar. */
export const trustedSenders = sqliteTable(
  'trusted_senders',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Em minúsculas, como em `messages.from_address`. */
    address: text('address').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.address] })],
);

/**
 * O que cada caixa aprendeu sobre spam. Sem chave estrangeira para a mensagem: o spam é apagado, e o
 * ensinamento fica.
 */
export const spamLessons = sqliteTable(
  'spam_lessons',
  {
    messageId: text('message_id').$type<MessageId>().primaryKey(),
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    /** `ham`: a pessoa tirou do spam. `kept`: ela arquivou, o que só ensina as palavras. */
    verdict: text('verdict', { enum: ['spam', 'ham', 'kept'] }).notNull(),
    sender: text('sender').notNull(),
    /** Resumo de cada palavra: o texto não fica aqui. */
    words: text('words', { mode: 'json' }).$type<string[]>().notNull(),
    taughtAt: integer('taught_at').notNull(),
  },
  (table) => [
    index('spam_lessons_verdict_idx').on(table.mailboxId, table.verdict, table.taughtAt),
    index('spam_lessons_sender_idx').on(table.mailboxId, table.sender),
  ],
);

/** Valem para todos os que acessam a caixa. */
export const filters = sqliteTable(
  'filters',
  {
    id: text('id').$type<FilterId>().primaryKey(),
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    conditions: text('conditions', { mode: 'json' }).$type<FilterConditions>().notNull(),
    actions: text('actions', { mode: 'json' }).$type<FilterActions>().notNull(),
  },
  (table) => [index('filters_mailbox_idx').on(table.mailboxId)],
);

export const blockedSenders = sqliteTable(
  'blocked_senders',
  {
    mailboxId: text('mailbox_id')
      .$type<MailboxId>()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    /** Um endereço ou um domínio, em minúsculas. */
    sender: text('sender').notNull(),
  },
  (table) => [primaryKey({ columns: [table.mailboxId, table.sender] })],
);

/** Vale para a instalação inteira: a reputação é do domínio, e não de uma caixa. */
export const suppressedAddresses = sqliteTable('suppressed_addresses', {
  /** Em minúsculas. */
  address: text('address').primaryKey(),
  reason: text('reason').$type<SuppressionReason>().notNull(),
  createdAt: integer('created_at').notNull(),
});

/** Só quem escreve vê o rascunho, mesmo em uma caixa compartilhada. */
export const drafts = sqliteTable(
  'drafts',
  {
    id: text('id').$type<DraftId>().primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromAddress: text('from_address').notNull(),
    recipients: text('recipients', { mode: 'json' }).$type<DraftContent['recipients']>().notNull(),
    subject: text('subject').notNull(),
    /** Só o começo, para o resumo da lista. */
    text: text('text').notNull(),
    body: text('body', { mode: 'json' }).$type<WrittenBody>().notNull().default([]),
    /** O que está sendo respondido ou encaminhado. */
    source: text('source', { mode: 'json' }).$type<DraftSource>(),
    hasSignature: integer('has_signature', { mode: 'boolean' }).notNull().default(true),
    /** Aumenta a cada gravação. */
    revision: integer('revision').notNull().default(1),
    updatedAt: integer('updated_at').notNull(),
    /**
     * Enquanto a mensagem não sai, o rascunho fica guardado e fora da lista. Desfazer apaga a
     * mensagem, e ele volta sozinho.
     */
    messageId: text('message_id')
      .$type<MessageId>()
      .references(() => messages.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('drafts_user_idx').on(table.userId, table.updatedAt),
    index('drafts_message_idx').on(table.messageId),
  ],
);

/**
 * Arquivos grandes, que saem como link. Sobrevivem ao rascunho, que some depois do envio: por isso
 * `draftId` não é chave estrangeira. Sem rascunho e sem validade, o cron apaga.
 */
export const sharedFiles = sqliteTable(
  'shared_files',
  {
    id: text('id').$type<DraftAttachmentId>().primaryKey(),
    draftId: text('draft_id').$type<DraftId>().notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    /** Vazio até a mensagem ser enviada. */
    expiresAt: integer('expires_at'),
  },
  (table) => [
    index('shared_files_draft_idx').on(table.draftId),
    index('shared_files_expiry_idx').on(table.expiresAt),
  ],
);

/** O id só não se repete no mesmo rascunho: copiar um rascunho mantém os ids que o corpo usa. */
export const draftAttachments = sqliteTable(
  'draft_attachments',
  {
    id: text('id').$type<DraftAttachmentId>().notNull(),
    draftId: text('draft_id')
      .$type<DraftId>()
      .notNull()
      .references(() => drafts.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    isInline: integer('is_inline', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.draftId, table.id] })],
);

/** Cada cópia de segurança e o ponto em que ela está. */
export const backups = sqliteTable(
  'backups',
  {
    id: text('id').$type<BackupId>().primaryKey(),
    trigger: text('trigger').$type<BackupTrigger>().notNull(),
    status: text('status').$type<BackupStatus>().notNull(),
    phase: text('phase').$type<BackupPhase>().notNull(),
    /** Onde a fase parou. O formato é de cada fase, e vazio é o começo. */
    position: text('position').notNull().default(''),
    /** Passos já dados. Um aviso repetido da fila traz um número antigo e não faz nada. */
    step: integer('step').notNull().default(0),
    startedAt: integer('started_at').notNull(),
    changedAt: integer('changed_at').notNull(),
    finishedAt: integer('finished_at'),
    failure: text('failure').$type<BackupFailure>(),
    damaged: integer('damaged').notNull().default(0),
    messages: integer('messages').notNull().default(0),
    files: integer('files').notNull().default(0),
    bytes: integer('bytes').notNull().default(0),
  },
  (table) => [
    index('backups_started_at_idx').on(table.startedAt),
    // Uma por vez.
    uniqueIndex('backups_running_idx')
      .on(table.status)
      .where(sql`status = 'running'`),
  ],
);

/** Arquivos que uma cópia gravou: os dados do banco e a lista dos originais e anexos. */
export const backupParts = sqliteTable(
  'backup_parts',
  {
    backupId: text('backup_id')
      .$type<BackupId>()
      .notNull()
      .references(() => backups.id, { onDelete: 'cascade' }),
    /** Começa pelo número do passo: a ordem do nome é a da cópia. */
    name: text('name').notNull(),
    rows: integer('rows').notNull(),
    size: integer('size').notNull(),
    sha256: text('sha256').notNull(),
  },
  (table) => [primaryKey({ columns: [table.backupId, table.name] })],
);

/** Originais e anexos que já estão no bucket de backup. Um arquivo só é copiado uma vez. */
export const backupFiles = sqliteTable(
  'backup_files',
  {
    key: text('key').primaryKey(),
    etag: text('etag').notNull(),
    size: integer('size').notNull(),
    /** Última cópia que encontrou o arquivo na instalação. */
    backupId: text('backup_id').$type<BackupId>().notNull(),
  },
  (table) => [index('backup_files_backup_id_idx').on(table.backupId, table.key)],
);
