import * as z from 'zod';

/** Vem do navegador e só evita um aviso repetido: se não servir, é como se não viesse. */
export function readClientId(value: string | undefined): string | undefined {
  return z.uuid().safeParse(value).data;
}
