import { draftIdSchema } from '@andoriko/contracts';

import { newDraftId } from './new-draft-id';

it('cria um id que a API aceita e que não se repete', () => {
  const ids = Array.from({ length: 50 }, newDraftId);
  expect(ids.every((id) => draftIdSchema.safeParse(id).success)).toBe(true);
  expect(new Set(ids).size).toBe(50);
});
