import type { ValidatorFn } from '@angular/forms';

interface Schema {
  safeParse(value: unknown): { success: boolean };
}

/** Valida um campo com o mesmo schema da API, para a regra existir em um lugar só. */
export function matchesSchema(schema: Schema): ValidatorFn {
  return ({ value }) => (schema.safeParse(value).success ? null : { schema: true });
}
