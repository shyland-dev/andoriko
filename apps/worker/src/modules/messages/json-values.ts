import { sql } from 'drizzle-orm';

/** Uma lista inteira em um parâmetro só: o D1 aceita até 100 por consulta. */
export const valuesOf = (list: unknown[]) => sql`json_each(${JSON.stringify(list)})`;
export const field = (name: string) => sql.raw(`value ->> '$.${name}'`);
