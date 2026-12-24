import type { UserId } from '@andoriko/contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
  createdAt: integer('created_at').notNull(),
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
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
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
