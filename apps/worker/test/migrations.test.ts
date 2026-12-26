import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

async function readSchema(database: D1Database): Promise<unknown[]> {
  const { results } = await database
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name",
    )
    .all();
  return results;
}

it('chega ao mesmo schema em banco vazio e em banco da versão anterior', async () => {
  expect(env.MIGRATIONS.length).toBeGreaterThan(0);
  await applyD1Migrations(env.EMPTY_DB, env.MIGRATIONS);

  await applyD1Migrations(env.PREVIOUS_DB, env.MIGRATIONS.slice(0, -1));
  await applyD1Migrations(env.PREVIOUS_DB, env.MIGRATIONS);

  const schema = await readSchema(env.EMPTY_DB);
  expect(schema).toContainEqual(expect.objectContaining({ name: 'settings' }));
  expect(await readSchema(env.PREVIOUS_DB)).toEqual(schema);
});

it('não perde dados ao aplicar de novo', async () => {
  await applyD1Migrations(env.EMPTY_DB, env.MIGRATIONS);
  await env.EMPTY_DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .bind('locale', '"pt-BR"', 0)
    .run();

  await applyD1Migrations(env.EMPTY_DB, env.MIGRATIONS);

  expect(await env.EMPTY_DB.prepare('SELECT value FROM settings').first('value')).toBe('"pt-BR"');
});
