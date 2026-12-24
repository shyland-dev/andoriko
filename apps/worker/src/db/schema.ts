import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Configuração da instalação. O valor é JSON, validado por quem lê. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
