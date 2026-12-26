import * as z from 'zod';

import './zod-config';

/** Criado pela interface: repetir uma gravação sem resposta não cria outro rascunho. */
export const draftIdSchema = z.uuid({ version: 'v7' }).brand<'DraftId'>();
export type DraftId = z.infer<typeof draftIdSchema>;
